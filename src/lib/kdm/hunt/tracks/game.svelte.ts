import { createContext, untrack } from "svelte";
import { Effect } from "effect";
import { getHashNavigation } from "#lib/app/navigation/hash-route.svelte.ts";
import { readHash, formatHash } from "#lib/app/navigation/hash.ts";
import { getActions } from "#lib/app/actions.ts";
import { getCollection } from "#lib/kdm/collection/state/collection.svelte.ts";
import { getHuntPreferences } from "../preferences.svelte.ts";
import type { HuntFace } from "../url.ts";
import {
  withGregalope,
  active,
  archive,
  configure,
  current,
  destination,
  discardCard,
  emptyConfig,
  fresh,
  restoreArchived,
  shuffleDiscardedCard,
  type Config,
  type Decks,
  type Save,
} from "./decks.ts";
import { byId, cards, included, names, type Track } from "./cards.ts";
import {
  draw,
  reveal,
  saveRecord,
  finishOutcome,
  needsOutcome,
  pendingEvent,
  reshuffle,
  resolveTimeLapse,
  type Outcome,
} from "./outcomes.ts";
import { settlement, TracksError } from "./store.ts";
export type { Track } from "./cards.ts";
export const defaultSettlementName = "Unnamed Settlement 1";
export type Panel = "Current event" | "Card index" | "Guide" | "Resolve" | "Reset decks" | "Reshuffle";
const expansions = [
  ...new Set(
    cards.flatMap((card) => [
      ...(card.pack === 2 && card.expansion ? [card.expansion] : []),
      ...(card.requires ?? []).filter((id) => id.startsWith("expansion-")),
    ]),
  ),
].sort();
const labels: Record<string, string> = { "expansion-dung-beetle-knight": "Dung Beetle Knight", "expansion-lonely-tree": "Lonely Tree" };
export class TracksGame {
  private navigation = getHashNavigation();
  private collection = getCollection();
  private preferences = getHuntPreferences();
  private run = getActions().run;
  private saved = $state.raw<Save>();
  private requested = $state(false);
  private standard = "";
  private tracksView = { hash: "#/tracks", blank: false, fromIndex: false, previewFace: "front" as HuntFace };
  private blank = $state(false);
  fromIndex = $state(false);
  private previewFace = $state<HuntFace>("front");
  busy = $state(false);
  error = $state("");
  openSettings = () => {};
  panel = $state<Panel>();
  editing = $state<string>();
  readonly ready = $derived(!!this.saved);
  readonly name = $derived(this.saved?.name || defaultSettlementName);
  readonly state = $derived(this.saved && withGregalope(this.saved.current, this.preferences.expansions.gregalopeCE));
  readonly config = $derived.by(() => {
    const config = this.state?.config ?? emptyConfig();
    return { ...config, promos: config.promos.filter((id) => id !== "38/ce") };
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
  readonly parts = $derived(readHash(this.navigation.hash ?? "") ?? []);
  readonly tracks = $derived(this.parts[0] === "tracks");
  readonly code = $derived(this.tracks ? this.parts.slice(1).join("/") : "");
  private readonly drawView = $derived(this.code === "draw");
  readonly landing = $derived(!this.code && !this.blank);
  readonly frame = $derived(this.state && current(this.state));
  readonly staged = $derived(this.selected ? this.state?.staged?.[this.selected] : undefined);
  readonly faceDown = $derived(this.drawView && !!this.staged);

  readonly live = $derived(this.frame?.id);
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
      !this.drawView &&
      (this.fromIndex || this.code.toLowerCase() === "38/base" || this.matches.length !== 1 || this.matches[0]?.id !== this.live),
  );
  readonly card = $derived(this.reference ? this.matches[0] : byId.get((this.drawView ? this.staged : this.live) ?? ""));
  readonly face = $derived(this.reference ? this.previewFace : (this.frame?.face ?? "back"));
  readonly prompt = $derived(this.state ? pendingEvent(this.state) : "");
  readonly pending = $derived(!!this.prompt || !!(this.state && needsOutcome(this.state)));
  readonly canUndo = $derived(!this.reference && !!this.saved?.undo.length);
  private owns(id: string) {
    return Object.entries(this.collection.state).some(([key, value]) => value.owned && key.startsWith("[" + JSON.stringify(id) + ","));
  }
  readonly expansions = $derived(
    expansions.map((id) => ({
      id,
      label:
        labels[id] ??
        id
          .replace(/^expansion-/, "")
          .split("-")
          .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
          .join(" "),
      owned: this.owns(id),
    })),
  );
  constructor() {
    // Collection and hash navigation initialize independently on direct links and drawer entry.
    $effect(() => {
      if ((this.requested || this.tracks) && this.collection.loadStatus !== "pending") untrack(() => this.load());
    });
  }
  ensure() {
    this.requested = true;
  }
  private load() {
    if (this.saved || this.busy || this.error) return;
    this.busy = true;
    this.run(
      settlement().pipe(
        Effect.tap((value) =>
          Effect.sync(() => {
            const config = emptyConfig();
            config.expansions = this.expansions.filter((e) => e.owned).map((e) => e.id);
            config.pack2 = config.expansions.length > 0;
            this.saved = value ? (structuredClone(value) as Save) : { version: 1, revision: 0, name: "", current: fresh(config), undo: [] };
          }),
        ),
        Effect.tapError((e) =>
          Effect.sync(() => {
            this.error = e.message;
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
    this.saved = undefined;
    this.error = "";
    this.load();
  }
  switchMode(tracks: boolean) {
    if (tracks === this.tracks) return;
    if (tracks) {
      this.standard = this.navigation.hash ?? "";
      const { hash, blank, fromIndex, previewFace } = this.tracksView;
      this.blank = blank;
      this.fromIndex = fromIndex;
      this.previewFace = previewFace;
      this.navigation.replace(hash);
    } else {
      this.tracksView = {
        hash: this.navigation.hash ?? "#/tracks",
        blank: this.blank,
        fromIndex: this.fromIndex,
        previewFace: this.previewFace,
      };
      this.blank = false;
      this.fromIndex = false;
      this.navigation.replace(this.standard);
    }
  }
  settings() {
    this.openSettings();
  }
  home() {
    this.fromIndex = false;
    this.blank = false;
    this.navigation.replace("#/tracks");
  }
  view(id: string, fromIndex = false) {
    this.fromIndex = fromIndex;
    this.previewFace = "front";
    this.blank = false;
    const code = fromIndex && id === "38" ? "38/base" : id;
    this.navigation.replace(formatHash(["tracks", ...code.split("/")]));
  }
  returnToDeck() {
    if (this.fromIndex) {
      this.home();
      this.panel = "Card index";
      return;
    }
    if (this.staged) {
      this.blank = false;
      this.navigation.replace("#/tracks/draw");
    } else if (this.frame) this.view(this.frame.id === "38/ce" ? "38" : this.frame.id);
    else if (this.selected) {
      this.blank = true;
      this.navigation.replace("#/tracks");
    } else this.home();
  }
  private commit(change: (s: Decks, save: Save) => boolean | void, history = true, navigate = false) {
    if (!this.saved || this.busy || this.error) return;
    const previous = this.saved;
    const next = { ...previous, current: structuredClone(this.state!), undo: previous.undo.slice() };
    if (change(next.current, next) === false) return;
    if (history) next.undo = [...previous.undo.slice(-29), previous.current];
    this.busy = true;
    const hash = this.navigation.hash;
    this.run(
      settlement(next).pipe(
        Effect.tap(() =>
          Effect.sync(() => {
            next.revision++;
            this.saved = next;
            if (navigate && this.tracks && this.navigation.hash === hash) this.returnToDeck();
          }),
        ),
        Effect.tapError((e) =>
          Effect.sync(() => {
            this.error = e.message;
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
    this.commit((_, save) => {
      save.name = name.trim();
    }, false);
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
      if (f) f.face = face;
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
    this.commit(
      (_, save) => {
        save.current = save.undo.pop()!;
      },
      false,
      true,
    );
  }
  apply(config: Config) {
    if (this.pending) {
      this.resolve();
      return;
    }
    if (JSON.stringify(config) === JSON.stringify(this.config)) return;
    this.commit((s) => {
      const next = structuredClone($state.snapshot(config));
      if (this.preferences.expansions.gregalopeCE) next.promos.push("38/ce");
      configure(s, next);
    });
  }
  reset() {
    this.panel = "Reset decks";
  }
  confirmReset() {
    this.commit(
      (s, save) => {
        save.current = fresh(s.config);
        save.undo = [];
      },
      false,
      true,
    );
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
    const data = {
      name: this.name,
      notes: s.notes,
      active: active(s),
      included: cards.filter((c) => included(c, s.config)).map((c) => c.id),
      discovered: Object.fromEntries(Object.entries(s.discoveries).map(([id, t]) => [id, names[t as Track] ?? ""])),
      pickaxe: s.pickaxe,
      survivor: s.survivor,
      resources: s.resources,
      promos: cards.filter((card) => card.role === "promo" && included(card, s.config)).map((card) => `${card.title} (${card.track})`),
      pack4: s.config.pack4,
      pack5: !!s.config.pack5,
    };
    this.run(
      Effect.tryPromise({
        try: async () => {
          const { exportSheets } = await import("./export.ts");
          await exportSheets(data);
        },
        catch: (cause) => new TracksError({ message: "Could not export the tracker sheets.", cause }),
      }),
    );
  }
}
export const [getTracksGame, setTracksGame] = createContext<TracksGame>();
