<script lang="ts">
  import { identity } from "#lib/helpers.ts";

  type Props = {
    tags: string[];
    selectedTags?: string[];
    label?: string;
    onTagClick?: (tag: string) => void;
    tagLabel?: (tag: string) => string;
  };

  let { tags, selectedTags, label, onTagClick, tagLabel = identity }: Props = $props();

  let dragging = $state(false);
  let dragged = false;
  let startX = 0;
  let startScrollLeft = 0;

  function selectTag(event: MouseEvent, tag: string) {
    if (dragged && event.detail !== 0) {
      event.preventDefault();
      dragged = false;
      return;
    }

    onTagClick?.(tag);
  }

  function dragScroll(rail: HTMLDivElement) {
    function onpointerdown(event: PointerEvent) {
      if (event.pointerType !== "mouse" || event.button !== 0) return;

      dragging = true;
      dragged = false;
      startX = event.clientX;
      startScrollLeft = rail.scrollLeft;
    }

    function onpointermove(event: PointerEvent) {
      if (!dragging) return;

      const distance = event.clientX - startX;
      if (!dragged && Math.abs(distance) < 4) return;

      if (!dragged) rail.setPointerCapture(event.pointerId);
      dragged = true;
      event.preventDefault();
      rail.scrollLeft = startScrollLeft - distance;
    }

    function finishDrag(event: PointerEvent) {
      if (!dragging) return;

      dragging = false;
      if (rail.hasPointerCapture(event.pointerId)) rail.releasePointerCapture(event.pointerId);
    }

    function onlostpointercapture() {
      dragging = false;
    }

    rail.addEventListener("pointerdown", onpointerdown);
    rail.addEventListener("pointermove", onpointermove);
    rail.addEventListener("pointerup", finishDrag);
    rail.addEventListener("pointercancel", finishDrag);
    rail.addEventListener("lostpointercapture", onlostpointercapture);

    return () => {
      rail.removeEventListener("pointerdown", onpointerdown);
      rail.removeEventListener("pointermove", onpointermove);
      rail.removeEventListener("pointerup", finishDrag);
      rail.removeEventListener("pointercancel", finishDrag);
      rail.removeEventListener("lostpointercapture", onlostpointercapture);
    };
  }
</script>

<div class={["rail", dragging && "is-dragging"]} aria-label={label} {@attach dragScroll}>
  {#each tags as tag (tag)}
    <button
      type="button"
      aria-pressed={selectedTags ? selectedTags.includes(tag) : undefined}
      onclick={(event) => selectTag(event, tag)}
      class={[dragging && "is-dragging"]}
    >
      {tagLabel(tag)}
    </button>
  {/each}
</div>

<style>
  .rail {
    display: flex;
    min-inline-size: 0;
    margin-inline: var(--tag-margin, 0);
    padding: var(--tag-rail-padding, 0.25rem 0.75rem);
    overflow-x: auto;
    gap: var(--tag-gap, 0.25rem);
    cursor: grab;
    scrollbar-width: none;

    &::-webkit-scrollbar {
      display: none;
    }

    &.is-dragging {
      cursor: grabbing;
    }
  }

  button {
    flex-shrink: 0;
    padding: var(--tag-padding, 0.25rem 0.5rem);
    border-radius: 99px;
    background: var(--panel);
    color: var(--tag-color, var(--foreground));
    font-size: var(--tag-font-size, inherit);
    white-space: nowrap;
    &[aria-pressed="true"] {
      background: var(--control-selected-background);
      color: var(--foreground);

      &:not(:focus-visible) {
        outline: var(--border-width) solid var(--control-selected-border);
        outline-offset: calc(-1 * var(--border-width));

        @media (forced-colors: active) {
          outline-color: Highlight;
        }
      }
    }

    &.is-dragging {
      cursor: grabbing;
    }
  }
  @media (hover: hover) {
    button:where(:enabled:hover:not(.is-dragging)) {
      background: var(--control-hover-background);
      color: var(--foreground);

      &[aria-pressed="true"] {
        background: var(--control-selected-hover-background);
      }
    }
  }
</style>
