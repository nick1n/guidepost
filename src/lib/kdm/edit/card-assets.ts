import { asset } from "$app/paths";
import { Effect, Schema } from "effect";
import { FetchHttpClient, HttpClient, HttpClientResponse } from "effect/http";
import { recipeArtworkPath } from "./recipe-backgrounds";

const fonts = {
  "Card Amplitude": "kdm/edit/amplitude-wide.woff2",
  "Card Nimbus": "kdm/edit/nimbus-san.woff2",
  "Card Silverado Medium": "kdm/edit/silverado-medium-condensed.woff2",
  "KD Icons": "kdm/fonts/kd-icons-v1.woff2",
} as const;

class CardAssetsError extends Schema.TaggedError<CardAssetsError>()("CardAssetsError", {
  message: Schema.String,
  cause: Schema.Defect(),
}) {}

export const decodeBackgroundImage = Effect.fn("ReferenceCards.decodeBackgroundImage")((file: Blob) =>
  Effect.tryPromise({
    try: async (signal) => {
      const image = await createImageBitmap(file);
      if (signal.aborted) image.close();
      return image;
    },
    catch: (cause) => new CardAssetsError({ message: "Could not open that image. Choose a supported image file.", cause }),
  }),
);

const assetError = (cause: unknown) => new CardAssetsError({ message: "Could not load the reference card templates.", cause });

const imagePaths = {
  atlas: "kdm/edit/template-layers.png",
  recipes: recipeArtworkPath,
} as const;

export type CardArtwork = { atlas: ImageBitmap; recipes?: ImageBitmap };
type CardAssetPath = (typeof fonts)[keyof typeof fonts] | (typeof imagePaths)[keyof typeof imagePaths];
const readAsset = Effect.fn("ReferenceCards.readAsset")((path: CardAssetPath) =>
  HttpClient.get(asset(path)).pipe(
    Effect.flatMap(HttpClientResponse.filterStatusOk),
    Effect.flatMap((response) => response.arrayBuffer),
    Effect.provideService(HttpClient.TracerPropagationEnabled, false),
    Effect.mapError(assetError),
  ),
);

const loadArtwork = Effect.fn("ReferenceCards.loadArtwork")(function* (path: (typeof imagePaths)[keyof typeof imagePaths]) {
  const bytes = yield* readAsset(path);
  return yield* Effect.acquireRelease(
    Effect.tryPromise({
      try: async (signal) => {
        const image = await createImageBitmap(new Blob([bytes]));
        if (signal.aborted) image.close();
        return image;
      },
      catch: assetError,
    }),
    (image) => Effect.sync(() => image.close()),
    { interruptible: true },
  );
});

const loadFonts = Effect.fn("ReferenceCards.loadFonts")(function* () {
  const faces = yield* Effect.forEach(
    Object.entries(fonts),
    ([name, path]) =>
      readAsset(path).pipe(
        Effect.flatMap((bytes) => Effect.tryPromise({ try: () => new FontFace(name, bytes).load(), catch: assetError })),
      ),
    { concurrency: "unbounded" },
  );
  yield* Effect.acquireRelease(
    Effect.sync(() => faces.forEach((face) => document.fonts.add(face))),
    () => Effect.sync(() => faces.forEach((face) => document.fonts.delete(face))),
  );
});

export const useCardAssets = Effect.fn("ReferenceCards.useAssets")(
  function* (ready: (atlas: ImageBitmap) => void) {
    const [atlas] = yield* Effect.all([loadArtwork(imagePaths.atlas), loadFonts()], {
      concurrency: "unbounded",
    });
    yield* Effect.sync(() => ready(atlas));
    yield* Effect.never;
  },
  Effect.scoped,
  Effect.provide(FetchHttpClient.layer),
);

export const useRecipeArtwork = Effect.fn("ReferenceCards.useRecipeArtwork")(
  function* (ready: (recipes: ImageBitmap) => void) {
    const recipes = yield* loadArtwork(imagePaths.recipes);
    yield* Effect.sync(() => ready(recipes));
    yield* Effect.never;
  },
  Effect.scoped,
  Effect.provide(FetchHttpClient.layer),
  Effect.mapError(({ cause }) => new CardAssetsError({ message: "Could not load the recipe backgrounds.", cause })),
);
