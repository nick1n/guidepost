<script lang="ts">
  import { KD_ICONS, type KdIconName } from "#lib/constants.ts";
  import type { ClassValue } from "svelte/elements";

  interface Props {
    i: KdIconName;
    label?: string;
    text?: string;
    num?: number;
    class?: ClassValue;
  }

  let { i, label, text, num, class: className }: Props = $props();
  const deckCode = $derived(i.startsWith("deck-") && i !== "deck-lantern" ? i.slice("deck-".length).toUpperCase() : undefined);
  const glyph = $derived(deckCode ? "deck" : i);
</script>

<span
  class={["kd-icon", i === "endeavor" && "kd-icon-endeavor", className]}
  role={label ? "img" : undefined}
  aria-label={label}
  aria-hidden={label ? undefined : "true"}
  data-glyph={KD_ICONS[glyph]}
  data-text={text || deckCode || undefined}
  data-num={num ?? undefined}
>
  <span>{KD_ICONS[glyph]}</span>
</span>

<style>
  @media (resolution < 2dppx) {
    .kd-icon {
      position: relative;
    }

    /* Keep the original glyph's advance and baseline while painting at twice the size. */
    .kd-icon > span {
      visibility: hidden;
    }

    .kd-icon::before {
      position: absolute;
      inline-size: 200%;
      inset: 0;
      transform: scale(0.5);
      transform-origin: top left;
      content: attr(data-glyph);
      font-size: 2em;
      will-change: transform;
    }
  }

  :global {
    @font-face {
      font-style: normal;
      font-weight: 400;
      src:
        url("/kdm/fonts/kd-icons-v1.woff2") format("woff2"),
        url("/kdm/fonts/kd-icons-v1.woff") format("woff");
      font-family: "KD Icons";
      font-display: block;
      -webkit-font-smoothing: antialiased;
      -moz-osx-font-smoothing: grayscale;
      text-rendering: geometricPrecision;
    }
    .kd-icon {
      display: inline-block;
      font-style: normal;
      font-weight: 400;
      line-height: var(--line-height-none);
      font-family: "KD Icons";
      text-rendering: geometricPrecision;
      text-transform: unset;
      -webkit-font-smoothing: antialiased;
      -moz-osx-font-smoothing: grayscale;

      &.kd-icon-endeavor {
        background: radial-gradient(circle closest-side, #fff 85%, transparent 85%);
        color: #272727;
        -webkit-text-stroke: 0.05em #ffffff60;
      }

      &[data-num],
      &[data-text] {
        position: relative;

        &::after {
          display: grid;
          position: absolute;
          place-items: center;
          inset: 0;
          padding-left: 0.22em;
          content: attr(data-text);
          color: var(--kd-icon-text, var(--background));
          font-size: 0.65em;
          line-height: var(--line-height-none);
          font-family: var(--font-sans);
          white-space: nowrap;
        }
      }

      &[data-num]::after {
        align-items: start;
        padding: 0;
        content: attr(data-num);
      }
    }
  }
</style>
