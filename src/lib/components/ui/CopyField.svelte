<script lang="ts">
  import { getActions } from "#lib/app/actions.ts";
  import { Effect, Fiber, Schema } from "effect";
  import { onDestroy } from "svelte";
  import Button from "./Button.svelte";

  class ClipboardCopyError extends Schema.TaggedError<ClipboardCopyError>()("ClipboardCopyError", {
    message: Schema.String,
    cause: Schema.Defect(),
  }) {}

  let {
    text,
    label,
    copyLabel,
    describedBy,
    successMessage = "Copied.",
    errorMessage = "Could not copy to the clipboard.",
    feedbackDuration,
    failedText = $bindable<string | undefined>(),
  }: {
    text: string;
    label: string;
    copyLabel: string;
    describedBy?: string;
    successMessage?: string;
    errorMessage?: string;
    feedbackDuration?: number;
    failedText?: string;
  } = $props();

  const actions = getActions();
  let copying = $state(false);
  let copiedText = $state<string>();
  const copied = $derived(copiedText === text);
  const failed = $derived(failedText === text);
  let resetFeedback: ReturnType<typeof setTimeout> | undefined;
  let copyFiber: Fiber.Fiber<unknown, unknown> | undefined;

  onDestroy(() => {
    clearTimeout(resetFeedback);
    if (copyFiber) Effect.runFork(Fiber.interrupt(copyFiber));
  });

  function onclick() {
    if (!text || copying) return;
    const value = text;
    clearTimeout(resetFeedback);
    copying = true;
    copiedText = undefined;
    failedText = undefined;
    copyFiber = actions.run(
      Effect.tryPromise({
        try: () => navigator.clipboard.writeText(value),
        catch: (cause) => new ClipboardCopyError({ message: errorMessage, cause }),
      }).pipe(
        Effect.tap(() =>
          Effect.sync(() => {
            copiedText = value;
            if (feedbackDuration !== undefined) resetFeedback = setTimeout(() => (copiedText = undefined), feedbackDuration);
          }),
        ),
        Effect.tapError(() => Effect.sync(() => (failedText = value))),
        Effect.ensuring(Effect.sync(() => (copying = false))),
      ),
    );
  }
</script>

<div class="copy-field">
  <input
    type="text"
    readonly
    value={text}
    disabled={!text}
    aria-label={label}
    aria-describedby={describedBy}
    onfocus={(event) => event.currentTarget.select()}
  />
  <Button class="copy-button" aria-label={copyLabel} {onclick} disabled={!text} aria-busy={copying}>
    {#key failed ? "error" : copied}
      <span
        class={[
          "control-icon icon-change",
          failed && "copy-error i-material-symbols:warning-outline",
          !failed && (copied ? "i-material-symbols:check" : "i-material-symbols:content-copy"),
        ]}
        aria-hidden="true"
      ></span>
    {/key}
  </Button>
  <span class="visually-hidden" role="status">{copied ? successMessage : ""}</span>
</div>

<style>
  .copy-field {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
  }

  input {
    border-start-end-radius: 0;
    border-end-end-radius: 0;

    &:focus-visible {
      z-index: 1;
    }
  }

  .copy-field :global(.copy-button) {
    display: grid;
    place-items: center;
    inline-size: var(--size-control);
    padding: 0;
    border-inline-start-width: 0;
    border-start-start-radius: 0;
    border-end-start-radius: 0;
  }

  .copy-error {
    color: var(--red-2);
  }

  @media (hover: hover) {
    input:has(+ :global(.copy-button:enabled:hover)) {
      border-inline-end-color: var(--control-hover-border);
    }
  }
</style>
