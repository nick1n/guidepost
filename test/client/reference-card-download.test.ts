import { describe, expect, it, vi } from "@effect/vitest";
import { Cause, Deferred, Effect, Exit, Fiber } from "effect";
import { createCardPng } from "#routes/kdm/reference-card/card-download.ts";

const png = new Blob(["canvas PNG"], { type: "image/png" });

function canvasSnapshot(blob: Blob | null) {
  return { toBlob: vi.fn((callback: BlobCallback) => callback(blob)) };
}

describe("reference card PNG creation", () => {
  it.effect("keeps the canvas snapshot if posting to the optimizer fails", () =>
    Effect.gen(function* () {
      const canvas = canvasSnapshot(png);
      const terminate = vi.fn();
      const postMessage = vi.fn(() => {
        throw new Error("Worker could not receive the image");
      });
      vi.stubGlobal(
        "Worker",
        class {
          postMessage = postMessage;
          terminate = terminate;
        },
      );
      const create = createCardPng(canvas);
      expect(canvas.toBlob).not.toHaveBeenCalled();
      expect(yield* create).toBe(png);
      expect(canvas.toBlob).toHaveBeenCalledWith(expect.any(Function), "image/png");
      expect(postMessage).toHaveBeenCalledWith(png);
      expect(terminate).toHaveBeenCalledOnce();
    }).pipe(Effect.ensuring(Effect.sync(() => vi.unstubAllGlobals()))),
  );

  it.effect("terminates an in-progress optimizer on interruption", () =>
    Effect.gen(function* () {
      const posted = yield* Deferred.make();
      const terminate = vi.fn();
      vi.stubGlobal(
        "Worker",
        class {
          postMessage() {
            Effect.runFork(Deferred.succeed(posted, undefined));
          }
          terminate = terminate;
        },
      );
      const fiber = yield* createCardPng(canvasSnapshot(png)).pipe(Effect.forkScoped);
      yield* Deferred.await(posted);
      yield* Fiber.interrupt(fiber);
      const result = yield* Fiber.await(fiber);
      expect(Exit.isFailure(result) && Cause.hasInterrupts(result.cause)).toBe(true);
      expect(terminate).toHaveBeenCalledOnce();
    }).pipe(Effect.ensuring(Effect.sync(() => vi.unstubAllGlobals()))),
  );

  it.effect("reports a failed canvas snapshot", () =>
    Effect.gen(function* () {
      const error = yield* Effect.flip(createCardPng(canvasSnapshot(null)));
      expect(error.message).toBe("The PNG could not be created.");
    }),
  );
});
