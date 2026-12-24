import { expansions, names } from "#lib/gen/hunt-names.json";
import { page } from "$app/state";
import { createContext, untrack } from "svelte";
import { Effect } from "effect";
import { getHashNavigation } from "#lib/app/navigation/hash-route.svelte.ts";
import { readHash, formatHash } from "#lib/app/navigation/hash.ts";
import { getActions } from "#lib/app/actions.ts";
import { getCollection } from "#lib/kdm/collection/state/collection.svelte.ts";
import { getHuntPreferences } from "#lib/kdm/hunt-cards/preferences.svelte.ts";
import type { HuntFace } from "#lib/kdm/hunt-cards/images.ts";
import {
  withHuntPromos,
  deckPromos,
  active,
  archive,
  configure,
  current,
  destination,
  discardCard,
  emptyConfig,
  fresh,
  restoreArchived,
  sameConfig,
  shuffleDiscardedCard,
  type Config,
  type Decks,
  type Save,
} from "./decks.ts";
import { byId, cards, huntOptions, included, decks, type Track } from "./cards.ts";
import {
  draw,
  removeRecord,
  reveal,
  saveRecord,
  finishOutcome,
  needsOutcome,
  pendingEvent,
  reshuffle,
  resolveTimeLapse,
  type Outcome,
} from "./outcomes.ts";
import type { DatabaseSession } from "#lib/app/database/session.ts";
import { DatabaseInvalidated } from "#lib/app/database/errors.ts";
import { settlement, TracksError } from "./dexie-store.ts";
export type { Track } from "./cards.ts";
export const defaultSettlementName = "Unnamed Settlement 1";
export type Panel = "Current event" | "Card index" | "Guide" | "Resolve" | "Reset decks" | "Reshuffle";
export class TracksGame {
  private navigation = getHashNavigation();
  private collection = getCollection();
  private preferences = getHuntPreferences();
  private run = getActions().run;
  private saved = $state.raw<Save>();
  private blank = $state(false);
  fromIndex = $state(false);
  private previewFace = $state<HuntFace>("front");
  busy = $state(false);
  private failure = $state.raw<DatabaseInvalidated | TracksError>();
  readonly error = $derived(this.failure?.message ?? "");
  readonly requiresReload = $derived(this.failure instanceof DatabaseInvalidated);
  openSettings = () => {};
  panel = $state<Panel>();
  editing = $state<string>();
  readonly ready = $derived(!!this.saved);
  readonly name = $derived(this.saved?.name || defaultSettlementName);
  private huntPromos = $derived.by(() => {
    const enabled = this.preferences.expansions;
    return huntOptions.filter(({ preference }) => enabled[preference]).map(({ card }) => card.id);
  });
  readonly state = $derived(this.saved && withHuntPromos(this.saved.current, this.huntPromos));
  readonly config = $derived.by(() => {
    const config = this.state?.config ?? emptyConfig();
    return { ...config, promos: deckPromos(config.promos) };
  });
  readonly selected = $derived(this.state?.selected ?? null);
  readonly counts = $derived({
    path: this.state?.piles.path.length ?? 0,
    trail: this.state?.piles.trail.length ?? 0,
    unknown: this.state?.piles.unknown.length ?? 0,
  });
  readonly discarded = $derived.by(() => {
    const counts = { path: 0, trail: 0, unknown: 0 };
    for (const id of this.state?.used ?? []) {
      const track = this.trackFor(id);
      if (track) counts[track]++;
    }
    return counts;
  });
  readonly tracks = $derived(page.route.id === "/kdm/tracks");
  readonly code = $derived(this.tracks ? (readHash(this.navigation.hash ?? "") ?? []).join("/") : "");
  readonly landing = $derived(!this.code && !this.blank);
  readonly frame = $derived(this.state && current(this.state));
  readonly staged = $derived(this.selected ? this.state?.staged?.[this.selected] : undefined);

  readonly live = $derived(this.staged ?? this.frame?.id);
  readonly matches = $derived.by(() => {
    const code = this.code.toLowerCase();
    if (!code) return [];
    if (code === "38" && this.preferences.expansions.gregalopeCE) return [byId.get("38/ce")!];
    if (code === "38/base") return cards.filter((c) => c.id === "38");
    const exact = cards.find((c) => c.id.toLowerCase() === code);
    return exact ? [exact] : cards.filter((c) => c.code.toLowerCase() === code);
  });
  readonly reference = $derived(
    !!this.code &&
      (this.fromIndex || this.code.toLowerCase() === "38/base" || this.matches.length !== 1 || this.matches[0]?.id !== this.live),
  );
  readonly faceDown = $derived(!!this.code && !this.reference && !!this.staged);
  readonly card = $derived(this.reference ? this.matches[0] : byId.get(this.live ?? ""));
  readonly face = $derived(this.reference ? this.previewFace : (this.frame?.face ?? "back"));
  readonly prompt = $derived(this.state ? pendingEvent(this.state) : "");
  readonly pending = $derived(!!this.prompt || !!(this.state && needsOutcome(this.state)));
  readonly canUndo = $derived(!this.reference && !!this.saved?.undo.length);
  readonly collectionReady = $derived(this.collection.loadStatus === "ready");
  owns(id: string) {
    return Object.entries(this.collection.state).some(([key, value]) => value.owned && key.startsWith("[" + JSON.stringify(id) + ","));
  }
  readonly expansions = $derived(
    expansions.map((id) => ({
      id,
      label: names[id as keyof typeof names],
      owned: this.owns(id),
    })),
  );
  constructor(private readonly database: DatabaseSession) {
    // The Tracks route and collection can become ready in either order.
    $effect(() => {
      if (this.tracks && this.collection.loadStatus !== "pending") untrack(() => this.load());
    });
  }
  private load() {
    if (this.saved || this.busy || this.error) return;
    this.busy = true;
    this.run(
      settlement(this.database).pipe(
        Effect.tap((value) =>
          Effect.sync(() => {
            if (value) {
              this.saved = value;
              return;
            }
            const config = emptyConfig();
            config.expansions = this.expansions.filter((e) => e.owned).map((e) => e.id);
            config.pack2 = config.expansions.length > 0;
            this.saved = { version: 1, revision: 0, name: "", current: fresh(config), undo: [] };
          }),
        ),
        Effect.tapError((e) =>
          Effect.sync(() => {
            this.failure = e;
          }),
        ),
        Effect.ensuring(
          Effect.sync(() => {
            this.busy = false;
          }),
        ),
      ),
    );
  }
  retry() {
    if (this.busy || this.requiresReload) return;
    this.saved = undefined;
    this.failure = undefined;
    this.load();
  }
  settings() {
    this.openSettings();
  }
  home() {
    this.fromIndex = false;
    this.blank = false;
    this.navigation.replace("");
  }
  view(id: string, fromIndex = false) {
    this.fromIndex = fromIndex;
    this.previewFace = "front";
    this.blank = false;
    const code = fromIndex && id === "38" ? "38/base" : id;
    this.navigation.replace(formatHash(code.split("/")));
  }
  returnToDeck() {
    if (this.fromIndex) {
      this.home();
      this.panel = "Card index";
      return;
    }
    if (this.live) this.view(this.live === "38/ce" ? "38" : this.live);
    else if (this.selected) {
      this.blank = true;
      this.navigation.replace("");
    } else this.home();
  }
  private commit(change: (s: Decks) => boolean | void, history = true, navigate = false) {
    return this.save((previous) => {
      const current = structuredClone(this.state!);
      if (change(current) === false) return;
      const undo = history ? previous.undo.slice(-29) : previous.undo;
      if (history) undo.push(previous.current);
      return { ...previous, current, undo };
    }, navigate);
  }
  private save(update: (previous: Save) => Save | undefined, navigate = false) {
    if (!this.saved || this.busy || this.error) return;
    const next = update(this.saved);
    if (!next) return;
    this.busy = true;
    const hash = this.navigation.hash;
    this.run(
      settlement(this.database, next).pipe(
        Effect.tap((saved) =>
          Effect.sync(() => {
            this.saved = saved;
            if (navigate && this.tracks && this.navigation.hash === hash) this.returnToDeck();
          }),
        ),
        Effect.tapError((e) =>
          Effect.sync(() => {
            this.failure = e;
          }),
        ),
        Effect.ensuring(
          Effect.sync(() => {
            this.busy = false;
          }),
        ),
      ),
    );
    return true;
  }
  rename(name: string) {
    this.save((save) => ({ ...save, current: this.state!, name: name.trim() }));
  }
  select(t: Track) {
    if (this.pending) {
      this.returnToDeck();
      return;
    }
    this.commit(
      (s) => {
        if (s.selected !== t) s.links = [];
        s.selected = t;
      },
      false,
      true,
    );
  }
  setFace(face: HuntFace) {
    if (this.reference) {
      this.previewFace = face;
      return;
    }
    if (this.faceDown && face === "front") {
      this.commit(reveal, true, true);
      return;
    }
    this.commit((s) => {
      const f = current(s);
      if (!f) return false;
      f.face = face;
      if (face === "back" && s.pending === f.id) s.pending = "";
    }, false);
  }
  draw() {
    if (this.pending || this.reference || !this.selected) return;
    if (!this.counts[this.selected]) {
      this.panel = "Reshuffle";
      return;
    }
    this.commit(draw, true, true);
  }
  refill(track = this.selected) {
    if (track) return this.commit((s) => reshuffle(s, track), true, !this.landing);
  }
  trackFor(id: string) {
    const c = byId.get(id);
    return c && this.state ? destination(c, this.state) : c?.track;
  }
  undo() {
    if (!this.canUndo) return;
    this.save((save) => ({ ...save, current: save.undo.at(-1)!, undo: save.undo.slice(0, -1) }), true);
  }
  apply(config: Config) {
    if (this.pending) {
      this.resolve();
      return;
    }
    if (sameConfig(config, this.config)) return;
    this.commit((s) => {
      const next = structuredClone($state.snapshot(config));
      next.promos.push(...this.huntPromos);
      configure(s, next);
    });
  }
  reset() {
    this.panel = "Reset decks";
  }
  confirmReset() {
    this.save((save) => ({ ...save, current: fresh(structuredClone(this.state!.config)), undo: [] }), true);
  }
  actions(id: string) {
    this.editing = id;
    this.panel = "Current event";
  }
  resolve() {
    if (!this.prompt && this.frame) this.actions(this.frame.id);
    else this.panel = "Resolve";
  }
  private outcome(change: (s: Decks) => boolean | void, navigate = false) {
    this.commit(
      (s) => {
        const event = current(s);
        if (change(s) === false) return false;
        if (event && event.id === this.editing) event.resolved = true;
      },
      true,
      navigate,
    );
  }
  noChange() {
    if (!this.pending || this.prompt || this.card?.mandatory) return;
    this.commit(finishOutcome);
  }
  require(id: string) {
    this.commit((s) => {
      if (!active(s).includes(id) || pendingEvent(s)) return false;
      s.pending = id;
    });
    this.panel = "Resolve";
  }
  resolveTimeLapse(usedRing: boolean) {
    this.commit((s) => resolveTimeLapse(s, usedRing));
  }
  record(value: string, resources: string[] = []) {
    this.commit((s) => saveRecord(s, value, resources));
  }
  removeRecord(id: string) {
    this.commit((s) => removeRecord(s, id));
  }
  cancelRequirement() {
    this.commit((s) => {
      s.pending = "";
    }, false);
  }
  choose(choice: Outcome) {
    this.outcome(choice.apply, choice.navigate);
  }
  archive(id: string) {
    this.outcome((s) => archive(s, id));
  }
  restore(id: string, target: Track) {
    this.commit((s) => restoreArchived(s, id, target));
  }
  discard(id: string) {
    this.commit((s) => discardCard(s, id));
  }
  shuffleIntoDeck(id: string, target: Track) {
    this.commit((s) => shuffleDiscardedCard(s, id, target));
  }
  back() {
    this.commit(
      (s) => {
        s.links.pop();
      },
      false,
      true,
    );
  }
  exportSheets() {
    const s = this.state;
    if (!s) return;
    const events = active(s);
    const spectre = events.includes("000") && this.trackFor("000");
    const data = {
      name: this.name === defaultSettlementName ? "" : this.name,
      notes: s.notes,
      active: events,
      included: cards.filter((c) => included(c, s.config)).map((c) => c.id),
      dreamSpectreTrack: spectre ? decks[spectre].name : undefined,
      pickaxe: s.pickaxe,
      survivor: s.survivor,
      resources: s.resources,
      promos: cards.filter((card) => card.role === "promo" && included(card, s.config)).map((card) => `${card.title} (${card.track})`),
    };
    this.run(
      Effect.tryPromise({
        try: async () => {
          const { exportSheets } = await import("./export/export.ts");
          await exportSheets(data);
        },
        catch: (cause) => new TracksError({ message: "Could not export the tracker sheets.", cause }),
      }),
    );
  }
}
export const [getTracksGame, setTracksGame] = createContext<TracksGame>();
