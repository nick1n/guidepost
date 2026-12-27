<script lang="ts">
  import { isPrimaryPointer } from "#lib/browser.ts";
  import { onDestroy, type Snippet } from "svelte";
  import { DURATION_FAST, DURATION_HOLD } from "#lib/constants.ts";
  import RippleLayer from "./RippleLayer.svelte";

  type Press = { id: number; x: number; y: number; bounds: DOMRect };

  // Render a native button with the supplied events and place the ripple inside its positioned surface.
  // coverParent lets a header's ripple cover sibling actions without making those actions hold targets.
  interface Props {
    ontap: () => void;
    onhold?: () => string | void;
    holdHint?: string;
    coverParent?: boolean;
    children: Snippet<[typeof events, Snippet, boolean]>;
  }

  let { ontap, onhold, holdHint, coverParent = false, children }: Props = $props();
  const hintId = $props.id();
  let layer: RippleLayer;
  let announcement = $state("");
  let holding = $state(false);
  let pointer: Press | undefined;
  let spaceDown = false;
  let suppressClick = false;
  let completed = false;
  let holdTimer: Timeout;
  let fadeTimer: Timeout;
  let watching = false;

  function showRipple(button: HTMLButtonElement, point?: Press) {
    clearTimeout(fadeTimer);
    const surface = coverParent ? button.parentElement! : button;
    layer.show(surface, point, coverParent ? undefined : point?.bounds);
    completed = false;
    suppressClick = false;
    announcement = "";
  }

  function fadeRipple() {
    clearTimeout(fadeTimer);
    holding = false;
    layer.fade();
  }

  function completeHold() {
    holdTimer = undefined;
    completed = true;
    holding = true;
    suppressClick = true;
    layer.complete();
    announcement = onhold?.() ?? "";
  }

  function startHold() {
    watchPress();
    clearTimeout(holdTimer);
    if (onhold) {
      holding = true;
      holdTimer = setTimeout(completeHold, DURATION_HOLD);
    }
  }

  function cancelPress() {
    if (!pointer && !spaceDown) return;
    clearTimeout(holdTimer);
    pointer = undefined;
    spaceDown = false;
    stopWatching();
    suppressClick = true;
    fadeRipple();
  }

  function onpointerdown(event: PointerEvent) {
    if (!isPrimaryPointer(event) || pointer || spaceDown) return;
    const button = event.currentTarget as HTMLButtonElement;
    pointer = { id: event.pointerId, x: event.clientX, y: event.clientY, bounds: button.getBoundingClientRect() };
    showRipple(button, pointer);
    startHold();
  }

  function onpointermove(event: PointerEvent) {
    if (pointer?.id !== event.pointerId) return;
    const { x, y, bounds } = pointer;
    if (
      Math.hypot(event.clientX - x, event.clientY - y) >= 6 ||
      event.clientX < bounds.left ||
      event.clientX > bounds.right ||
      event.clientY < bounds.top ||
      event.clientY > bounds.bottom
    )
      cancelPress();
  }

  function onpointerup(event: PointerEvent) {
    if (pointer?.id !== event.pointerId) return;
    clearTimeout(holdTimer);
    pointer = undefined;
    stopWatching();
    suppressClick = completed;
    fadeRipple();
  }

  function onpointercancel(event: PointerEvent) {
    if (pointer?.id === event.pointerId) cancelPress();
  }

  function onclick(event: MouseEvent) {
    if (suppressClick && event.detail > 0) {
      suppressClick = false;
      return;
    }
    suppressClick = false;
    if (!layer.active() || event.detail === 0) {
      showRipple(event.currentTarget as HTMLButtonElement);
      fadeTimer = setTimeout(fadeRipple, DURATION_FAST / 2);
    }
    ontap();
  }

  function onkeydown(event: KeyboardEvent) {
    const button = event.currentTarget as HTMLButtonElement;
    if (event.repeat && (event.key === " " || event.key === "Enter")) {
      event.preventDefault();
      return;
    }
    if (event.key === "Enter" && event.shiftKey && onhold) {
      event.preventDefault();
      cancelPress();
      showRipple(button);
      completeHold();
      fadeTimer = setTimeout(fadeRipple, DURATION_FAST);
    } else if (event.key === " ") {
      event.preventDefault();
      if (pointer || spaceDown) return;
      spaceDown = true;
      showRipple(button);
      startHold();
    } else if (event.key === "Enter") suppressClick = false;
  }

  function onkeyup(event: KeyboardEvent) {
    if (event.key !== " ") return;
    event.preventDefault();
    if (!spaceDown) return;
    spaceDown = false;
    stopWatching();
    clearTimeout(holdTimer);
    if (!completed) ontap();
    suppressClick = false;
    fadeRipple();
  }

  function oncontextmenu(event: MouseEvent) {
    if (onhold) event.preventDefault();
  }

  function dismissWithEscape(event: KeyboardEvent) {
    if (event.key === "Escape") cancelPress();
  }

  // Idle controls need no global listeners; track release and cancellation only during a press.
  function watchPress() {
    if (watching) return;
    watching = true;
    window.addEventListener("pointermove", onpointermove);
    window.addEventListener("pointerup", onpointerup);
    window.addEventListener("pointercancel", onpointercancel);
    window.addEventListener("blur", cancelPress);
    window.addEventListener("resize", cancelPress);
    window.addEventListener("keydown", dismissWithEscape);
    document.addEventListener("visibilitychange", cancelPress);
  }

  function stopWatching() {
    if (!watching) return;
    watching = false;
    window.removeEventListener("pointermove", onpointermove);
    window.removeEventListener("pointerup", onpointerup);
    window.removeEventListener("pointercancel", onpointercancel);
    window.removeEventListener("blur", cancelPress);
    window.removeEventListener("resize", cancelPress);
    window.removeEventListener("keydown", dismissWithEscape);
    document.removeEventListener("visibilitychange", cancelPress);
  }

  onDestroy(() => {
    stopWatching();
    clearTimeout(holdTimer);
    clearTimeout(fadeTimer);
  });

  const events = {
    onclick,
    onpointerdown,
    onkeydown,
    onkeyup,
    oncontextmenu,
    onblur: cancelPress,
    get "aria-describedby"() {
      return onhold && holdHint ? hintId : undefined;
    },
  };
</script>

{@render children(events, paint, holding)}
{#if onhold}
  {#if holdHint}<span class="visually-hidden" id={hintId}>{holdHint}</span>{/if}
  <span class="visually-hidden" role="status">{announcement}</span>
{/if}

{#snippet paint()}
  <RippleLayer bind:this={layer} hold={Boolean(onhold)} />
{/snippet}
