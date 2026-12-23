import { byId, included, isSecret, names, tracks, type Card, type Track } from "./cards.ts";
import { active, archive, current, discover, drawCard, evolve, remove, reshufflePile, revealCard, type Decks } from "./decks.ts";
export function pendingEvent(s: Decks) {
  if (s.pending) return s.pending;
  const event = current(s);
  return event?.id === "69A" && event.hoursRing === undefined ? event.id : "";
}
export const records: Record<string, { label: string; text?: boolean; replace?: boolean; required?: boolean }> = {
  "20A": { label: "Record archived pickaxe" },
  "50B": { label: "Record lost survivor", text: true, replace: true },
  "86A": { label: "Record archived resources", replace: true },
  "86B": { label: "Return archived resources", replace: true, required: true },
  "06A": { label: "Record disorder", text: true },
  "19A": { label: "Record hanging gear", text: true, replace: true },
};
function recordTarget(card: Card) {
  return records[card.id]?.replace ? card.targets?.[0] : undefined;
}
export const destiny = byId.get(byId.get("69A")!.additions![0])!;
export function draw(s: Decks) {
  return !pendingEvent(s) && !needsOutcome(s) && drawCard(s);
}

export function reveal(s: Decks) {
  if (pendingEvent(s) || needsOutcome(s) || !revealCard(s)) return false;
  const id = s.recent[0].id;
  if (records[id]?.required) s.pending = id;
  return true;
}
export function reshuffle(s: Decks, track: Track) {
  if (s.selected === track && (pendingEvent(s) || needsOutcome(s))) return false;
  return reshufflePile(s, track);
}
export type Outcome = {
  label: string;
  apply: (state: Decks) => boolean | void;
  navigate?: boolean;
};

// Derive the draw gate and the dialog from the same legal choices. Apply a whole
// printed result to the commit's working copy so undo restores every affected pile.
export function outcomes(s: Decks, card: Card) {
  const { id } = card;
  const choices: Outcome[] = [];
  const live = active(s);
  const available = (key: string) => !s.archived.includes(key) && included(byId.get(key)!, s.config);
  const missing = (key: string) => available(key) && !live.includes(key);
  if (s.archived.includes(id)) return { choices };
  const targets = live.includes(id) ? (card.targets ?? []).filter(available).map((key) => byId.get(key)!) : [];
  const [target] = targets;
  const replacement = recordTarget(card);
  const canRecord = live.includes(id) && (id !== "20A" || !s.pickaxe) && (!replacement || available(replacement));
  const record = canRecord ? records[id]?.label : undefined;

  if (id === "000") {
    const rolls = { path: "1-4", trail: "5-8", unknown: "9+" };
    for (const track of tracks)
      choices.push({
        label: rolls[track] + " Place in " + names[track],
        apply(state) {
          remove(state, id);
          discover(state, card, track);
        },
      });
  }
  if (id === "20B" && s.pickaxe)
    choices.push({
      label: "Recover the pickaxe",
      apply(state) {
        state.pickaxe = false;
      },
    });
  if (id === "50A" && s.survivor)
    choices.push({
      label: "Return " + s.survivor + " to the settlement",
      apply(state) {
        state.survivor = "";
      },
    });
  if (id === "06A" && s.notes[id])
    choices.push({
      label: "Erase recorded disorder (" + s.notes[id] + ")",
      apply(state) {
        delete state.notes[id];
      },
    });
  if (card.family === "18" && target) {
    choices.push({
      label: "Random 18 variation",
      apply: (state) => evolve(state, card, targets[Math.floor(Math.random() * targets.length)]),
    });
  } else if ((!replacement || id === "50B") && id !== "82B") {
    // 35B prefers Scattered Masks until it has been permanently removed.
    for (const to of id === "35B" ? targets.slice(0, 1) : targets) {
      choices.push({ label: "Replace with " + to.label, apply: (state) => evolve(state, card, to) });
    }
  }
  if (id === "19B" && target && s.notes["19A"])
    choices.push({
      label: "Erase hanging gear and replace with " + target.label,
      apply(state) {
        delete state.notes["19A"];
        return evolve(state, card, target);
      },
    });
  const additions = (card.additions ?? []).filter(missing).map((key) => byId.get(key)!);
  if (id === "70A" && additions.length) {
    choices.push({
      label: "Add missing Labyrinths",
      apply(state) {
        for (const addition of additions) discover(state, addition, addition.track!);
      },
    });
  } else if (id !== "69A")
    for (const addition of additions) {
      const track = addition.track!;
      const label = "Add " + addition.label + " to " + names[track];
      if (!target || !card.mandatory) choices.push({ label, apply: (state) => discover(state, addition, track) });
      if (target)
        choices.push({
          label: label + " and replace with " + target.code,
          apply(state) {
            if (!evolve(state, card, target)) return false;
            discover(state, addition, track);
          },
        });
    }
  for (const key of card.followUps ?? []) {
    if (!s.selected || s.archived.includes(key)) continue;
    // Split Up is also called by Slenderman without the Shifting Plains deck.
    if (!available(key) && !(id === "39B" && key === "143")) continue;
    if (id === "overgrown-ruins" && key !== (s.config.pack4 ? "82A" : "82")) continue;
    const next = byId.get(key)!;
    const follow = (state: Decks) => {
      if (!state.selected || pendingEvent(state)) return false;
      if (isSecret(next)) state.discoveries[key] ??= "";
      state.links.push({ id: key, source: next.track ?? state.selected, face: "front" });
    };
    choices.push({ label: "Follow " + next.label, apply: follow, navigate: true });
    if (id === "baby-and-the-sword")
      choices.push({
        label: "Archive and follow " + next.label,
        navigate: true,
        apply(state) {
          archive(state, id);
          return follow(state);
        },
      });
  }
  if (card.archive && (id !== "baby-and-the-sword" || !choices.length)) {
    choices.push({
      label: "Archive " + card.code + (target ? " and replace with " + target.code : ""),
      apply(state) {
        if (target && !evolve(state, card, target)) return false;
        archive(state, id);
      },
    });
  }
  return { choices, record };
}
export function needsOutcome(s: Decks) {
  const event = current(s);
  if (!event || event.resolved || event.id === "69A") return false;
  const card = byId.get(event.id);
  if (!card) return false;
  const { choices, record } = outcomes(s, card);
  return !!record || choices.length > 0;
}
export function finishOutcome(s: Decks) {
  const event = current(s);
  if (event) event.resolved = true;
}
export function saveRecord(s: Decks, value: string, resources: string[] = []) {
  const id = s.pending;
  if (!records[id]) return false;
  if (records[id].text && !value.trim()) return false;
  if (id === "86A" && (resources.length < 1 || resources.length > 2)) return false;
  const target = recordTarget(byId.get(id)!);
  if (target && !s.archived.includes(target) && !evolve(s, byId.get(id)!, byId.get(target)!)) return false;
  if (current(s)?.id === id) finishOutcome(s);
  if (id === "06A" || id === "19A") s.notes[id] = value.trim();
  if (id === "20A") s.pickaxe = true;
  if (id === "50B") s.survivor = value.trim();
  if (id === "86A") s.resources = resources;
  if (id === "86B") s.resources = [];

  s.pending = "";
  return true;
}

export function resolveTimeLapse(s: Decks, usedRing: boolean) {
  const event = current(s);
  if (event?.id !== "69A" || pendingEvent(s) !== event.id) return false;
  event.hoursRing = usedRing;
  if (usedRing) discover(s, destiny, destiny.track!);
  s.pending = "";
  return true;
}
