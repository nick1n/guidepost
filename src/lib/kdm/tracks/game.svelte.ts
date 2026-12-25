import { expansions, names } from "#lib/gen/hunt-names.json";
import { page } from "$app/state";
import { createContext, tick, untrack } from "svelte";
import { SvelteSet } from "svelte/reactivity";
import { Effect, Result } from "effect";
import { parseCollectionKey } from "#lib/types/collection.ts";
import { getHashNavigation } from "#lib/app/navigation/hash-route.svelte.ts";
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
import { cardCode, cardLocation, cardMatches, isBaseGregalopeLocation } from "./card-location.ts";
import { remember, undoDeck, undoIndex } from "./history.ts";
import {
  draw,
  removeRecord,
  turnCard,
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
  private snapshot = $state.raw<Save>();
  private blank = $state(false);
  fromIndex = $state(false);
  private previewFace = $state<HuntFace>("front");
  busy = $state(false);
  reversing = false;
  private failure = $state.raw<DatabaseInvalidated | TracksError>();
  readonly error = $derived(this.failure?.message ?? "");
  readonly requiresReload = $derived(this.failure instanceof DatabaseInvalidated);
  openSettings = () => {};
  panel = $state<Panel>();
  editing = $state<string>();
  readonly ready = $derived(!!this.snapshot);
  readonly name = $derived(this.snapshot?.name || defaultSettlementName);
  private huntPromos = $derived.by(() => {
    const enabled = this.preferences.expansions;
    return huntOptions.filter(({ preference }) => enabled[preference]).map(({ card }) => card.id);
  });
  readonly state = $derived(this.snapshot && withHuntPromos(this.snapshot.current, this.huntPromos));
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
  readonly code = $derived(this.tracks ? cardCode(this.navigation.hash ?? "") : "");
  readonly landing = $derived(!this.code && !this.blank);
  readonly frame = $derived(this.state && current(this.state));
  readonly staged = $derived(this.selected ? this.state?.staged?.[this.selected] : undefined);

  readonly live = $derived(this.staged ?? this.frame?.id);
  readonly matches = $derived(cardMatches(this.code, this.preferences.expansions.gregalopeCE));
  readonly reference = $derived(
    !!this.code && (this.fromIndex || isBaseGregalopeLocation(this.code) || this.matches.length !== 1 || this.matches[0]?.id !== this.live),
  );
  readonly faceDown = $derived(!!this.code && !this.reference && !!this.staged);
  readonly card = $derived(this.reference ? this.matches[0] : byId.get(this.live ?? ""));
  readonly face = $derived(this.reference ? this.previewFace : (this.frame?.face ?? "back"));
  readonly prompt = $derived(this.state ? pendingEvent(this.state) : "");
  readonly pending = $derived(!!this.prompt || !!(this.state && needsOutcome(this.state)));
  private undoPosition = $derived(!this.reference && this.snapshot ? undoIndex(this.snapshot) : -1);
  readonly canUndo = $derived(this.undoPosition >= 0);
  readonly collectionReady = $derived(this.collection.loadStatus === "ready");
  private readonly ownedItemIds = $derived.by(() => {
    const ids = new SvelteSet<string>();
    for (const [key, entry] of Object.entries(this.collection.state)) {
      if (!entry.owned) continue;
      const parsed = parseCollectionKey(key);
      if (Result.isSuccess(parsed)) ids.add(parsed.success[0]);
    }
    return ids;
  });
  owns(id: string) {
    return this.ownedItemIds.has(id);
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
  private runSettlement<A>(operation: Effect.Effect<A, DatabaseInvalidated | TracksError>, onSuccess: (value: A) => void) {
    this.busy = true;
    this.run(
      operation.pipe(
        Effect.map(onSuccess),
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
  private load() {
    if (this.snapshot || this.busy || this.error) return;
    this.runSettlement(settlement(this.database), (saved) => {
      if (saved) {
        this.snapshot = saved;
        return;
      }
      const config = emptyConfig();
      config.expansions = this.expansions.filter((e) => e.owned).map((e) => e.id);
      config.pack2 = config.expansions.length > 0;
      this.snapshot = { version: 1, revision: 0, name: "", current: fresh(config), undo: [] };
    });
  }
  retry() {
    if (this.busy || this.requiresReload) return;
    this.snapshot = undefined;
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
    this.showCard(id, fromIndex ? "index" : "direct");
  }
  private showCard(id: string, source: Parameters<typeof cardLocation>[1]) {
    this.fromIndex = source === "index";
    this.previewFace = "front";
    this.blank = false;
    this.navigation.replace(cardLocation(id, source));
  }
  returnToDeck() {
    if (this.fromIndex) {
      this.home();
      this.panel = "Card index";
      return;
    }
    if (this.live) this.showCard(this.live, "deck");
    else if (this.selected) {
      this.blank = true;
      this.navigation.replace("");
    } else this.home();
  }
  private commit(change: (s: Decks) => boolean | void, { undoable = true, navigate = false, owner = this.selected } = {}) {
    return this.save(
      (previous, state) => {
        const current = structuredClone(state);
        if (change(current) === false) return;
        const undo = undoable ? remember(previous.undo, state, current, owner) : previous.undo;
        return { ...previous, current, undo };
      },
      { navigate },
    );
  }
  private save(update: (previous: Save, state: Decks) => Save | undefined, { navigate = false, reverse = false } = {}) {
    if (!this.snapshot || !this.state || this.busy || this.error) return;
    const next = update(this.snapshot, this.state);
    if (!next) return;
    const hash = this.navigation.hash;
    this.runSettlement(settlement(this.database, next), (saved) => {
      this.snapshot = saved;
      if (reverse) {
        // Only the cards leaving and entering in this render should slide backwards.
        this.reversing = true;
        void tick().then(() => (this.reversing = false));
      }
      if (navigate && this.tracks && this.navigation.hash === hash) this.returnToDeck();
    });
    return true;
  }
  rename(name: string) {
    const trimmed = name.trim();
    this.save((save, current) => (save.name === trimmed ? undefined : { ...save, current, name: trimmed }));
  }
  select(t: Track) {
    if (this.pending) {
      this.returnToDeck();
      return;
    }
    if (this.selected === t) {
      if (!this.busy && !this.error) this.returnToDeck();
      return;
    }
    this.commit(
      (s) => {
        s.links = [];
        s.selected = t;
      },
      { undoable: false, navigate: true },
    );
  }
  setFace(face: HuntFace) {
    if (this.reference) {
      this.previewFace = face;
      return;
    }
    if (!this.snapshot || !this.state || this.busy || this.error) return;
    const state = turnCard(this.state, face);
    if (!state) return;
    // Keep the face and event prompts in memory until the next gameplay save.
    this.snapshot = { ...this.snapshot, current: state };
  }
  draw() {
    if (this.pending || this.reference || !this.selected) return;
    if (!this.counts[this.selected]) {
      this.panel = "Reshuffle";
      return;
    }
    this.commit(draw, { navigate: true });
  }
  refill(track = this.selected) {
    if (track) return this.commit((s) => reshuffle(s, track), { navigate: !this.landing, owner: track });
  }
  trackFor(id: string) {
    const c = byId.get(id);
    return c && this.state ? destination(c, this.state) : c?.track;
  }
  undo() {
    if (!this.canUndo) return;
    this.save((save) => undoDeck(save, this.undoPosition), { navigate: true, reverse: true });
  }
  apply(config: Config) {
    if (this.pending) {
      this.resolve();
      return;
    }
    if (sameConfig(config, this.config)) return;
    this.commit(
      (s) => {
        const next = $state.snapshot(config);
        configure(s, { ...next, promos: [...next.promos, ...this.huntPromos] });
      },
      { owner: null },
    );
  }
  reset() {
    this.panel = "Reset decks";
  }
  confirmReset() {
    this.save((save, state) => ({ ...save, current: fresh(structuredClone(state.config)), undo: [] }), { navigate: true });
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
      { navigate },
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
    this.commit(
      (s) => {
        s.pending = "";
      },
      { undoable: false },
    );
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
      { undoable: false, navigate: true },
    );
  }
  exportSheets() {
    const s = this.state;
    if (!s) return;
    const events = active(s);
    const spectre = events.includes("000") && this.trackFor("000");
    const includedCards = cards.filter((card) => included(card, s.config));
    const data = {
      name: this.name === defaultSettlementName ? "" : this.name,
      notes: s.notes,
      active: events,
      included: includedCards.map((card) => card.id),
      dreamSpectreTrack: spectre ? decks[spectre].name : undefined,
      pickaxe: s.pickaxe,
      survivor: s.survivor,
      resources: s.resources,
      promos: includedCards.filter((card) => card.role === "promo").map((card) => `${card.title} (${card.track})`),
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
