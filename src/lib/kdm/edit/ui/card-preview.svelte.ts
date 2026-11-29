import type { Actions } from "#lib/app/actions.ts";
import { Effect, Fiber } from "effect";
import { useCardAssets } from "../card-assets";
import { createCardPng, downloadCardPng } from "../card-download";
import { cardFilename, type Card } from "../card-model";
import { drawCard } from "../card-renderer";

export function createCardPreview(actions: Actions, getCard: () => Card) {
  let canvas = $state<HTMLCanvasElement>();
  let artwork = $state<ImageBitmap>();
  let assetError = $state("");
  let exportError = $state("");
  let metrics = $state.raw<ReturnType<typeof drawCard>>();
  let exporting = $state(false);
  let exportedPreview: { png?: Blob } = {};
  let exportFiber: Fiber.Fiber<unknown, unknown> | undefined;

  function start() {
    const fiber = actions.run(
      useCardAssets((image) => (artwork = image)).pipe(Effect.tapError((error) => Effect.sync(() => (assetError = error.message)))),
    );
    return () => {
      if (exportFiber) Effect.runFork(Fiber.interrupt(exportFiber));
      Effect.runFork(Fiber.interrupt(fiber));
    };
  }

  function paint(element: HTMLCanvasElement) {
    canvas = element;
    const ctx = element.getContext("2d");
    metrics = ctx && artwork ? drawCard(ctx, getCard(), artwork) : undefined;
    exportedPreview = {};
  }

  function savePng() {
    if (!canvas || !artwork || exporting) return;
    const filename = cardFilename(getCard().title);
    // Each paint replaces the cache entry, so a save in flight only updates its own snapshot.
    const preview = exportedPreview;
    const png = preview.png ? Effect.succeed(preview.png) : createCardPng(canvas);
    exporting = true;
    exportError = "";
    exportFiber = actions.run(
      png.pipe(
        Effect.flatMap((blob) => {
          preview.png = blob;
          return downloadCardPng(blob, filename);
        }),
        Effect.tapError((error) => Effect.sync(() => (exportError = error.message))),
        Effect.ensuring(Effect.sync(() => (exporting = false))),
      ),
    );
  }

  return {
    get artworkReady() {
      return artwork !== undefined;
    },
    get canSave() {
      return !!canvas && !!artwork && !exporting;
    },
    get exporting() {
      return exporting;
    },
    get metrics() {
      return metrics;
    },
    get assetError() {
      return assetError;
    },
    get exportError() {
      return exportError;
    },
    paint,
    savePng,
    start,
  };
}
