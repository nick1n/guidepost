import type { Actions } from "#lib/app/actions.ts";
import { Effect, Fiber } from "effect";
import { untrack } from "svelte";
import { useCardAssets, useRecipeArtwork } from "../card-assets";
import { createCardPng, downloadCardPng } from "../card-download";
import { cardFilename, type Card } from "../card-model";
import { drawCard } from "../card-renderer";
import { recipeBackgroundSlot } from "../recipe-backgrounds";

export function createCardPreview(actions: Actions, getCard: () => Card) {
  let canvas = $state<HTMLCanvasElement>();
  let atlas = $state<ImageBitmap>();
  let recipes = $state<ImageBitmap>();
  let recipeError = $state("");
  let recipeFiber: Fiber.Fiber<unknown, unknown> | undefined;
  let recipePreloadAttempted = false;
  const needsRecipes = $derived(recipeBackgroundSlot(getCard().background) !== undefined);
  const artworkReady = $derived(!!atlas && (!needsRecipes || !!recipes));
  const loadingRecipeArtwork = $derived(!!atlas && needsRecipes && !recipes && !recipeError);
  let assetError = $state("");
  let assetFiber: Fiber.Fiber<unknown, unknown> | undefined;
  let exportError = $state("");
  let metrics = $state.raw<ReturnType<typeof drawCard>>();
  let exporting = $state(false);
  let exportedPreview: { png?: Blob } = {};
  let exportFiber: Fiber.Fiber<unknown, unknown> | undefined;

  function loadAssets() {
    assetError = "";
    assetFiber = actions.run(
      useCardAssets((image) => (atlas = image)).pipe(Effect.tapError((error) => Effect.sync(() => (assetError = error.message)))),
    );
  }

  function start() {
    loadAssets();
    return () => {
      if (exportFiber) Effect.runFork(Fiber.interrupt(exportFiber));
      if (recipeFiber) Effect.runFork(Fiber.interrupt(recipeFiber));
      if (assetFiber) Effect.runFork(Fiber.interrupt(assetFiber));
    };
  }

  function loadRecipes() {
    if (recipeFiber) return;
    recipeFiber = actions.run(
      useRecipeArtwork((image) => (recipes = image)).pipe(
        Effect.catch((error) => {
          if (!needsRecipes) {
            // An optional preload failure leaves the next recipe selection free to try again.
            recipeFiber = undefined;
            return Effect.void;
          }
          recipeError = error.message;
          return Effect.fail(error);
        }),
      ),
    );
  }

  function preloadRecipeArtwork() {
    if (recipePreloadAttempted) return;
    recipePreloadAttempted = true;
    loadRecipes();
  }

  function paint(element: HTMLCanvasElement) {
    canvas = element;
    if (loadingRecipeArtwork) untrack(loadRecipes);
    const ctx = element.getContext("2d");
    metrics = ctx && atlas && artworkReady ? drawCard(ctx, getCard(), { atlas, recipes: needsRecipes ? recipes : undefined }) : undefined;
    if (!artworkReady) ctx?.clearRect(0, 0, element.width, element.height);
    exportedPreview = {};
  }

  function savePng() {
    if (!canvas || !artworkReady || exporting) return;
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
      return artworkReady;
    },
    get canSave() {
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
    get recipeError() {
      return needsRecipes ? recipeError : "";
    },
    get loadingRecipeArtwork() {
      return loadingRecipeArtwork;
    },
    preloadRecipeArtwork,
    retryRecipeArtwork() {
      if (!recipeError) return;
      recipeFiber = undefined;
      recipeError = "";
    },
    get exportError() {
      return exportError;
    },
    paint,
    savePng,
    start,
  };
}
