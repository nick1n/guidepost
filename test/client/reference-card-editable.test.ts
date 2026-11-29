import { expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { cardTextLimits } from "#routes/kdm/reference-card/card.ts";
import { captureCardSnapshot, restoreCardSnapshot } from "#routes/kdm/reference-card/card-snapshot.ts";
import { createEditableCard, readEditableCard } from "#routes/kdm/reference-card/editable-card.ts";
import { initialCard } from "#routes/kdm/reference-card/templates.ts";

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
