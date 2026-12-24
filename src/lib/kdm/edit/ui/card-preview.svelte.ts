import type { Actions } from "#lib/app/actions.ts";
import { COPY_SUCCESS_DURATION } from "#lib/constants.ts";
import { Effect, Fiber } from "effect";
import { untrack } from "svelte";
import { isArmorBanner, ribbons } from "../model/ribbons";
import { useCardAssets, useOptionalArtwork, type OptionalArtwork, type CardAssetsError } from "../render/assets";
import { copyCardPng, createCardPng, downloadCardPng, type PngExportError } from "../files/download";
import { cardFilename, hasCardHeader, type Card } from "../model/card";
import { drawCard } from "../render/renderer";
import { recipeIndex } from "../model/backgrounds";

type PngDestination = "save" | "copy";

function createOptionalArtwork(actions: Actions, kind: OptionalArtwork, isNeeded: () => boolean) {
  let image = $state.raw<ImageBitmap>();
  let error = $state("");
  let fiber: Fiber.Fiber<void, CardAssetsError> | undefined;
  const needed = $derived(isNeeded());

  function load() {
    if (fiber) return;
    fiber = actions.run(
      useOptionalArtwork(kind, (artwork) => (image = artwork)).pipe(
        Effect.catch((failure) => {
          if (!needed) {
            fiber = undefined;
            return Effect.void;
          }
          error = failure.message;
          return Effect.fail(failure);
        }),
      ),
    );
  }

  return {
    get image() {
      return needed ? image : undefined;
    },
    get ready() {
      return !needed || !!image;
    },
    get loading() {
      return needed && !image && !error;
    },
    get error() {
      return needed ? error : "";
    },
    load,
    retry() {
      if (!error) return;
      fiber = undefined;
      error = "";
    },
    stop() {
      if (fiber) Effect.runFork(Fiber.interrupt(fiber));
    },
  };
}

export function createCardPreview(actions: Actions, getCard: () => Card) {
  let canvas = $state<HTMLCanvasElement>();
  let atlas = $state<ImageBitmap>();
  const recipes = createOptionalArtwork(actions, "recipes", () => recipeIndex.has(getCard().background));
  const armorBanners = createOptionalArtwork(actions, "armorBanners", () => {
    const card = getCard();
    return isArmorBanner(ribbons.get(card.ribbon)) && hasCardHeader(card);
  });
  const optionalArtwork = [
    {
      artwork: recipes,
      loadingMessage: "Loading recipe background…",
      action: { label: "Retry", ariaLabel: "Retry recipe backgrounds", onclick: recipes.retry },
    },
    {
      artwork: armorBanners,
      loadingMessage: "Loading armor banner…",
      action: { label: "Retry", ariaLabel: "Retry armor banners", onclick: armorBanners.retry },
    },
  ];
  const artworkReady = $derived(!!atlas && optionalArtwork.every(({ artwork }) => artwork.ready));
  const optionalArtworkError = $derived.by(() => {
    for (const { artwork, action } of optionalArtwork) {
      const message = artwork.error;
      if (message) return { message, warning: true, action };
    }
  });
  const artworkLoadingMessage = $derived(atlas ? (optionalArtwork.find(({ artwork }) => artwork.loading)?.loadingMessage ?? "") : "");
  let assetError = $state("");
  let assetFiber: Fiber.Fiber<void, CardAssetsError> | undefined;
  let exportError = $state.raw<{ destination: PngDestination; message: string }>();
  let copiedImage = $state(false);
  let resetCopyFeedback: ReturnType<typeof setTimeout> | undefined;
  let metrics = $state.raw<ReturnType<typeof drawCard>>();
  let exporting = $state<PngDestination>();
  let exportedPreview: { png?: Blob } = {};
  let exportFiber: Fiber.Fiber<void, PngExportError> | undefined;

  function loadAssets() {
    assetError = "";
    assetFiber = actions.run(
      useCardAssets((image) => (atlas = image)).pipe(Effect.tapError((error) => Effect.sync(() => (assetError = error.message)))),
    );
  }

  function start() {
    loadAssets();
    return () => {
      clearTimeout(resetCopyFeedback);
      if (exportFiber) Effect.runFork(Fiber.interrupt(exportFiber));
      for (const { artwork } of optionalArtwork) artwork.stop();
      if (assetFiber) Effect.runFork(Fiber.interrupt(assetFiber));
    };
  }

  function paint(element: HTMLCanvasElement) {
    canvas = element;
    if (atlas) {
      for (const { artwork } of optionalArtwork) {
        if (artwork.loading) untrack(artwork.load);
      }
    }
    const ctx = element.getContext("2d");
    metrics =
      ctx && atlas && artworkReady
        ? drawCard(ctx, getCard(), { atlas, recipes: recipes.image, armorBanners: armorBanners.image })
        : undefined;
    if (!artworkReady) ctx?.clearRect(0, 0, element.width, element.height);
    exportedPreview = {};
    copiedImage = false;
    if (untrack(() => exportError?.destination) === "copy") exportError = undefined;
  }

  function exportPng(destination: PngDestination) {
    if (!canvas || !artworkReady || exporting) return;
    // Each paint replaces the cache entry, so an export in flight only updates its own snapshot.
    const preview = exportedPreview;
    const png = preview.png
      ? Effect.succeed(preview.png)
      : createCardPng(canvas).pipe(Effect.tap((blob) => Effect.sync(() => (preview.png = blob))));
    let exportImage: Effect.Effect<void, PngExportError>;
    if (destination === "copy") {
      clearTimeout(resetCopyFeedback);
      copiedImage = false;
      exportImage = copyCardPng(png).pipe(
        Effect.tap(() =>
          Effect.sync(() => {
            if (preview !== exportedPreview) return;
            copiedImage = true;
            resetCopyFeedback = setTimeout(() => (copiedImage = false), COPY_SUCCESS_DURATION);
          }),
        ),
      );
    } else {
      const filename = cardFilename(getCard(), "png");
      exportImage = png.pipe(Effect.flatMap((blob) => downloadCardPng(blob, filename)));
    }
    exporting = destination;
    exportError = undefined;
    exportFiber = actions.run(
      exportImage.pipe(
        Effect.tapError((error) =>
          Effect.sync(() => {
            if (destination === "save" || preview === exportedPreview) exportError = { destination, message: error.message };
          }),
        ),
        Effect.ensuring(Effect.sync(() => (exporting = undefined))),
      ),
      { success: destination === "copy" ? "Image copied." : false },
    );
  }

  return {
    get artworkReady() {
      return artworkReady;
    },
    get canExport() {
      return !!canvas && artworkReady && !exporting;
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
    retryAssets() {
      if (assetError) loadAssets();
    },
    get optionalArtworkError() {
      return optionalArtworkError;
    },
    get artworkLoadingMessage() {
      return artworkLoadingMessage;
    },
    get exportError() {
      return exportError?.message;
    },
    get copiedImage() {
      return copiedImage;
    },
    get copyFailed() {
      return exportError?.destination === "copy";
    },
    paint,
    exportPng,
    start,
  };
}
