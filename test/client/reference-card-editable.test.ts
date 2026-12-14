import { expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { cardTextLimits } from "#lib/kdm/edit/card-model.ts";
import { captureCardSnapshot, restoreCardSnapshot } from "#lib/kdm/edit/card-snapshot.ts";
import { createEditableCard, readEditableCard } from "#lib/kdm/edit/editable-card.ts";
import { cardFromTemplate, initialCard } from "#lib/kdm/edit/templates.ts";

it.effect("round-trips an editable snapshot with the original background bytes and template baseline", () =>
  Effect.gen(function* () {
    const headerWatermarks = [...initialCard.headerWatermarks];
    const card = { ...initialCard, title: "At the lantern’s light", headerWatermarks };
    const original = new Uint8Array([0, 255, 138, 0]);
    const retained = {
      source: new Blob([original], { type: "image/png" }),
      name: "art.png",
      x: 20,
      y: -15,
      scale: 125,
      opacity: 70,
    };
    const snapshot = captureCardSnapshot(card, initialCard, "analyze", retained);
    card.title = "Later edit";
    headerWatermarks.length = 0;

    const file = yield* createEditableCard(snapshot);
    const recovered = yield* readEditableCard(file);
    const restored = restoreCardSnapshot(recovered);

    expect(file.type).toBe("application/json");
    expect(restored.card).toMatchObject({ title: "At the lantern’s light", headerWatermarks: initialCard.headerWatermarks });
    expect(restored.card.backgroundImage).toBeUndefined();
    expect(restored.baseline).toEqual(initialCard);
    expect(restored.template).toBe("analyze");
    expect(restored.image).toMatchObject({ name: "art.png", x: 20, y: -15, scale: 125, opacity: 70 });
    const image = restored.image;
    if (!image) throw new Error("Expected the original background source");
    expect(image.source.type).toBe("image/png");
    const bytes = yield* Effect.promise(() => image.source.arrayBuffer());
    expect(new Uint8Array(bytes)).toEqual(original);
  }),
);

it.effect("round-trips cards without an image and rejects unknown format versions", () =>
  Effect.gen(function* () {
    const snapshot = captureCardSnapshot(initialCard, initialCard, "");
    const file = yield* createEditableCard(snapshot);
    expect(yield* readEditableCard(file)).toEqual(snapshot);

    const json = yield* Effect.promise(() => file.text());
    const invalid = new Blob([json.replace('"version":1', '"version":2')], { type: file.type });
    expect(yield* Effect.flip(readEditableCard(invalid))).toMatchObject({ _tag: "EditableCardError" });
  }),
);

it.effect("preserves the recipe layout and built-in artwork through editable export", () =>
  Effect.gen(function* () {
    const recipe = cardFromTemplate("crafting-recipe");
    const snapshot = captureCardSnapshot({ ...recipe, title: "My recipe" }, recipe, "crafting-recipe");
    const file = yield* createEditableCard(snapshot);
    const restored = restoreCardSnapshot(yield* readEditableCard(file));

    expect(restored.template).toBe("crafting-recipe");
    expect(restored.card).toMatchObject({ title: "My recipe", layout: "crafting-recipe", background: "beacon-shield" });
    expect(restored.baseline).toEqual(recipe);
  }),
);

it.effect("rejects editable files with overlong text in either the card or baseline", () =>
  Effect.gen(function* () {
    const snapshot = captureCardSnapshot(initialCard, initialCard, "");
    const card = { ...snapshot.card, content: "x".repeat(cardTextLimits.content + 1) };
    const baseline = { ...snapshot.baseline, title: "x".repeat(cardTextLimits.title + 1) };
    for (const input of [
      { ...snapshot, card },
      { ...snapshot, baseline },
    ]) {
      const file = yield* createEditableCard(input);
      expect(yield* Effect.flip(readEditableCard(file))).toMatchObject({ _tag: "EditableCardError" });
    }
  }),
);

it.effect("round-trips body inversion with the selected background", () =>
  Effect.gen(function* () {
    const card = { ...initialCard, background: "Injury" as const, invertBody: true };
    const snapshot = captureCardSnapshot(card, initialCard, "");
    const file = yield* createEditableCard(snapshot);
    expect(yield* readEditableCard(file)).toEqual(snapshot);
  }),
);

it.effect("round-trips a custom recipe border", () =>
  Effect.gen(function* () {
    const recipe = cardFromTemplate("crafting-recipe");
    const card = { ...recipe, type: "Custom recipe" as const, headerBorder: "#123456" };
    const snapshot = captureCardSnapshot(card, recipe, "crafting-recipe");
    const file = yield* createEditableCard(snapshot);
    expect(yield* readEditableCard(file)).toEqual(snapshot);
  }),
);

it.effect("keeps the armor layout and bonus in an editable card with the Watcher watermark", () =>
  Effect.gen(function* () {
    const armor = cardFromTemplate("clothed-satiated");
    const card = {
      ...armor,
      armorBonus: "+3",
      footer: "When attacked",
      headerWatermarks: ["Watcher"] as const,
    };
    const snapshot = captureCardSnapshot(card, armor, "clothed-satiated");
    const file = yield* createEditableCard(snapshot);
    expect(yield* readEditableCard(file)).toEqual(snapshot);
  }),
);
