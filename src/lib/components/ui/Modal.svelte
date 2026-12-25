<script lang="ts">
  import ModalAction from "./ModalAction.svelte";
  import { flushSync, type Snippet } from "svelte";
  import type { KeyboardEventHandler, FocusEventHandler } from "svelte/elements";
  import { createSwipeDismiss } from "#lib/swipe-dismiss.svelte.ts";
  import DragHandle from "../DragHandle.svelte";
  import InlineMarkdown from "../InlineMarkdown.svelte";

  interface Props {
    title: string;
    hideTitle?: boolean;
    description?: string;
    descriptionId?: string;
    children?: Snippet;
    footer?: Snippet;
    ondismiss?: Noop;
    onconfirm?: Noop;
    confirmLabel?: string;
    variant?: "primary" | "destructive";
    confirmDisabled?: boolean;
    icon?: string;
    onkeydown?: KeyboardEventHandler<HTMLDialogElement>;
    onfocusin?: FocusEventHandler<HTMLDialogElement>;
    element?: HTMLDialogElement;
  }

  let {
    title,
    hideTitle = false,
    description,
    descriptionId,
    children,
    footer,
    ondismiss,
    onconfirm,
    confirmLabel = "Confirm",
    variant = "primary",
    confirmDisabled = false,
    icon = variant === "destructive" ? "i-material-symbols:warning-outline" : undefined,
    onkeydown,
    onfocusin,
    element = $bindable(),
  }: Props = $props();

  const id = $props.id();
  const describedBy = $derived(descriptionId ?? (description ? `${id}-description` : undefined));
  let open = $state(false);
  let showShortcuts = $state(false);
  let sheet: HTMLDivElement;
  let footerElement: HTMLElement;
  const dismissal = createSwipeDismiss(dismiss);

  export function closingTransition() {
    // Resizing a closed sheet can animate its position. Only the fade signals dismissal.
    if (element?.open) return;
    return sheet.getAnimations().find((animation) => animation instanceof CSSTransition && animation.transitionProperty === "opacity");
  }

  export function show() {
    flushSync();
    if (!element?.isConnected || element.open || closingTransition()) return false;
    dismissal.reset();
    element.inert = false;
    element.showModal();
    open = true;
    return true;
  }

  export function close() {
    if (!element?.open) return false;
    // Restore transitions before removing the native open state after a drag.
    if (dismissal.distance !== undefined) flushSync(() => dismissal.reset());
    element.close();
    element.inert = true;
    open = false;
    showShortcuts = false;
    return true;
  }

  function dismiss() {
    if (close()) ondismiss?.();
  }

  function confirm() {
    if (!onconfirm || confirmDisabled || !close()) return;
    onconfirm();
  }

  function onclick(event: MouseEvent) {
    if (event.target === element) dismiss();
  }

  function oncancel(event: Event) {
    event.preventDefault();
    dismiss();
  }

  function handleShortcut(event: KeyboardEvent) {
    if (!open || event.defaultPrevented || event.isComposing || event.repeat) return;
    // Replacing the focused panel can leave focus on the body until the next Tab.
    const target = event.target;
    if (!(target instanceof Node) || (target !== document.body && !element?.contains(target))) return;
    showShortcuts = event.ctrlKey || event.altKey;
    if (showShortcuts || event.metaKey || event.shiftKey || !/^[a-z]$/i.test(event.key)) return;
    if (
      target instanceof HTMLElement &&
      (target.isContentEditable || target.closest("input:not([type=radio], [type=checkbox]), textarea, select"))
    )
      return;
    const action = footerElement.querySelector<HTMLElement>(`:is(button:enabled, a[href])[aria-keyshortcuts="${event.key.toUpperCase()}"]`);
    if (!action) return;
    event.preventDefault();
    action.click();
  }

  function onkeyup(event: KeyboardEvent) {
    if (showShortcuts) showShortcuts = event.ctrlKey || event.altKey;
  }

  function onblur() {
    showShortcuts = false;
  }
</script>

<svelte:window onkeydown={handleShortcut} {onkeyup} {onblur} />

<div class={["scrim", open && "is-open"]} aria-hidden="true"></div>
<dialog
  bind:this={element}
  inert
  aria-labelledby={id}
  aria-describedby={describedBy}
  style:--color-modal-accent={variant === "destructive" ? "var(--destructive)" : "var(--accent)"}
  {onclick}
  {oncancel}
  {onkeydown}
  {onfocusin}
  {@attach dismissal.attach}
>
  <div
    class="sheet"
    bind:this={sheet}
    data-dragging={dismissal.distance !== undefined}
    style:translate={dismissal.distance !== undefined ? `0 ${dismissal.distance}px` : undefined}
  >
    <header data-drag-handle>
      <DragHandle />
      <h2 {id} class={hideTitle ? "visually-hidden" : undefined} style:justify-self={description || icon ? "stretch" : "center"}>
        {title}
        {#if icon}<span class={["icon", icon]} aria-hidden="true"></span>{/if}
      </h2>
    </header>
    <div class="body">
      {#if description}
        <div class="content">
          <p id={describedBy}><InlineMarkdown text={description} /></p>
          {@render children?.()}
        </div>
      {:else}
        {@render children?.()}
      {/if}
    </div>
    <footer bind:this={footerElement} data-show-shortcuts={showShortcuts || undefined}>
      {#if footer || onconfirm}
        <div class="actions">
          {#if footer}
            {@render footer()}
          {:else}
            <ModalAction class="action" label="Cancel" onclick={dismiss} />
            <ModalAction class="action confirm" label={confirmLabel} reserved="C" {variant} onclick={confirm} disabled={confirmDisabled} />
          {/if}
        </div>
      {/if}
    </footer>
  </div>
</dialog>

<style>
  .scrim {
    visibility: hidden;
    z-index: 7;
    position: fixed;
    inset: 0;
    background: #00000080;
    opacity: 0;
    transition:
      opacity var(--duration-fast),
      visibility var(--duration-fast);

    &.is-open {
      visibility: visible;
      opacity: 1;
    }
  }
  dialog {
    /* Measure the inert sheet before native focus runs, without affecting page flow. */
    display: grid;
    position: fixed;
    inline-size: 100%;
    max-inline-size: 100%;
    max-block-size: calc(var(--viewport-height) - 2rem);
    margin: auto;
    inset: 0;
    padding: 0;
    overflow: visible;
    border: 0;
    background: transparent;
    color: var(--foreground);
    transition: overlay var(--duration-fast);
    transition-behavior: allow-discrete;
    &::backdrop {
      background: transparent;
    }
  }
  .sheet {
    display: grid;
    grid-template-rows: auto minmax(0, 1fr) auto;
    min-block-size: 0;
    max-block-size: inherit;
    translate: 0 calc(50dvh + 50%);
    border: var(--border-width) solid var(--modal-border-color, var(--grey-7));
    border-radius: var(--radius-card);
    backdrop-filter: var(--filter-glass);
    background: var(--surface-glass);
    box-shadow:
      0 1rem 4rem #00000099,
      inset 0 1px #ffffff0a;
    opacity: 0;
    transition:
      opacity var(--duration-fast) var(--ease-standard),
      translate var(--duration-fast) var(--ease-standard);
  }
  dialog[open] .sheet {
    translate: 0 0;
    opacity: 1;
  }
  .sheet[data-dragging="true"] {
    transition: none;
  }
  header {
    display: grid;
    justify-items: center;
    padding: 0 1rem;
    gap: 0.5rem;
  }
  h2 {
    display: flex;
    align-items: center;
    /* Reserve the scaled icon's extra width without increasing the heading's height. */
    gap: calc(var(--size-icon-control) + 0.5rem);
    font-weight: var(--font-bold);
    font-size: var(--text-lg);
    font-family: var(--font-display);
  }

  .body {
    display: grid;
    grid-template-rows: minmax(0, 1fr);
    grid-template-columns: minmax(0, 1fr);
    min-block-size: 0;
    overflow-y: auto;
    overscroll-behavior-y: contain;
  }
  footer {
    padding: 0.5rem;
  }
  .content {
    display: grid;
    padding: 1rem;
    gap: 1rem;
    text-align: start;
  }
  @media (min-width: 32rem) {
    dialog {
      inline-size: max-content;
      max-inline-size: calc(100% - 2rem);
    }
    .content {
      inline-size: var(--modal-content-width, 24rem);
      max-inline-size: 100%;
    }
  }
  .icon {
    --size-icon: var(--size-icon-control);
    flex: none;
    margin-inline-start: auto;
    transform-origin: right;
    scale: 2;
    color: var(--color-modal-accent);
  }
  p {
    color: var(--muted-foreground);
    text-wrap: pretty;
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: 0.5rem;
  }

  @media (prefers-reduced-motion: reduce) {
    .sheet,
    dialog[open] .sheet {
      translate: none;
    }
  }
</style>
