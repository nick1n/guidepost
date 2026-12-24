import { Effect, Schema } from "effect";

export class CardDownloadError extends Schema.TaggedError<CardDownloadError>()("CardDownloadError", {
  message: Schema.String,
  cause: Schema.optional(Schema.Defect()),
}) {}

class CardClipboardError extends Schema.TaggedError<CardClipboardError>()("CardClipboardError", {
  message: Schema.String,
  cause: Schema.Defect(),
}) {}

export type PngExportError = CardDownloadError | CardClipboardError;

const encodeError = (cause?: unknown) => new CardDownloadError({ message: "The PNG could not be created.", cause });

function snapshotPng(canvas: Pick<HTMLCanvasElement, "toBlob">) {
  return Effect.callback<Blob, CardDownloadError>((resume) => {
    try {
      canvas.toBlob((blob) => resume(blob ? Effect.succeed(blob) : Effect.fail(encodeError())), "image/png");
    } catch (cause) {
      resume(Effect.fail(encodeError(cause)));
    }
  });
}

function optimizeInWorker(png: Blob) {
  return Effect.callback<Blob>((resume) => {
    let worker: Worker | undefined;
    function finish(blob: Blob) {
      worker?.terminate();
      resume(Effect.succeed(blob));
    }

    try {
      worker = new Worker(new URL("./png-export.worker.ts", import.meta.url), { type: "module" });
      worker.onmessage = ({ data }: MessageEvent<unknown>) => finish(data instanceof Blob ? data : png);
      worker.onerror = (event) => {
        event.preventDefault();
        finish(png);
      };
      worker.onmessageerror = () => finish(png);
      worker.postMessage(png);
    } catch {
      finish(png);
    }
    return Effect.sync(() => worker?.terminate());
  }).pipe(Effect.timeoutOrElse({ duration: "10 seconds", orElse: () => Effect.succeed(png) }));
}

export const createCardPng = Effect.fn("ReferenceCards.createPng")((canvas: Pick<HTMLCanvasElement, "toBlob">) =>
  snapshotPng(canvas).pipe(Effect.flatMap(optimizeInWorker)),
);

export const downloadCardFile = Effect.fn("ReferenceCards.downloadFile")((file: Blob, filename: string, failureMessage: string) =>
  Effect.try({
    try: () => {
      const url = URL.createObjectURL(file);
      const link = document.createElement("a");
      try {
        link.href = url;
        link.download = filename;
        document.body.append(link);
        link.click();
      } finally {
        link.remove();
        // Give the browser time to begin the download before releasing the Blob.
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
    },
    catch: (cause) => new CardDownloadError({ message: failureMessage, cause }),
  }),
);

export function downloadCardPng(png: Blob, filename: string) {
  return downloadCardFile(png, filename, "The PNG download could not be started.");
}

export const copyCardPng = Effect.fn("ReferenceCards.copyPng")((png: Effect.Effect<Blob, CardDownloadError>) =>
  Effect.tryPromise({
    try: async (signal) => {
      // Safari needs the write to begin during the click, before PNG encoding finishes.
      const encoding = new AbortController();
      const image = Effect.runPromise(png, { signal: AbortSignal.any([signal, encoding.signal]) });
      // A denied write may never read the image promise.
      void image.catch(() => {});
      try {
        await navigator.clipboard.write([new ClipboardItem({ "image/png": image })]);
      } finally {
        encoding.abort();
      }
    },
    catch: (cause) => new CardClipboardError({ message: "Could not copy the image. Use Save PNG to download it.", cause }),
  }),
);
