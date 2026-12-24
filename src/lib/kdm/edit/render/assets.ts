import { asset } from "$app/paths";
import { Effect, Schema } from "effect";
import { FetchHttpClient, HttpClient, HttpClientResponse } from "effect/http";
import { ARMOR_BANNER_ARTWORK_PATH, RECIPE_ARTWORK_PATH } from "#lib/constants.ts";

const fonts = {
  "Card Amplitude": "kdm/edit/amplitude-wide.woff2",
  "Card Nimbus": "kdm/edit/nimbus-san.woff2",
  "Card Silverado Medium": "kdm/edit/silverado-medium-condensed.woff2",
  "KD Icons": "kdm/fonts/kd-icons-v1.woff2",
} as const;

export class CardAssetsError extends Schema.TaggedError<CardAssetsError>()("CardAssetsError", {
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

const assetError = (cause: unknown) => new CardAssetsError({ message: "Could not load the card preview.", cause });

const atlasPath = "kdm/edit/template-layers.png";
const optionalArtwork = {
  recipes: { path: RECIPE_ARTWORK_PATH, message: "Could not load the recipe backgrounds." },
  armorBanners: { path: ARMOR_BANNER_ARTWORK_PATH, message: "Could not load the armor banners." },
} as const;
export type OptionalArtwork = keyof typeof optionalArtwork;
export type CardArtwork = { atlas: ImageBitmap } & Partial<Record<OptionalArtwork, ImageBitmap>>;
type ArtworkPath = typeof atlasPath | (typeof optionalArtwork)[OptionalArtwork]["path"];
type CardAssetPath = (typeof fonts)[keyof typeof fonts] | ArtworkPath;
const readAsset = Effect.fn("ReferenceCards.readAsset")((path: CardAssetPath) =>
  HttpClient.get(asset(path)).pipe(
    Effect.flatMap(HttpClientResponse.filterStatusOk),
    Effect.flatMap((response) => response.arrayBuffer),
    Effect.provideService(HttpClient.TracerPropagationEnabled, false),
    Effect.mapError(assetError),
  ),
);

const loadArtwork = Effect.fn("ReferenceCards.loadArtwork")(function* (path: ArtworkPath) {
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
    const [atlas] = yield* Effect.all([loadArtwork(atlasPath), loadFonts()], {
      concurrency: "unbounded",
    });
    yield* Effect.sync(() => ready(atlas));
    yield* Effect.never;
  },
  Effect.scoped,
  Effect.provide(FetchHttpClient.layer),
);

export const useOptionalArtwork = Effect.fn("ReferenceCards.useOptionalArtwork")(
  function* (kind: OptionalArtwork, ready: (image: ImageBitmap) => void) {
    const { path, message } = optionalArtwork[kind];
    const image = yield* loadArtwork(path).pipe(Effect.mapError(({ cause }) => new CardAssetsError({ message, cause })));
    yield* Effect.sync(() => ready(image));
    yield* Effect.never;
  },
  Effect.scoped,
  Effect.provide(FetchHttpClient.layer),
);
