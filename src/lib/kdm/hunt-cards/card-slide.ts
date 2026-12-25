import { backOut, cubicOut } from "svelte/easing";
import { prefersReducedMotion } from "svelte/motion";

function slide(direction: -1 | 1) {
  return (_node: Element, { reverse = false }: { reverse?: boolean } = {}) => ({
    duration: prefersReducedMotion.current ? 0 : 500,
    easing: direction === -1 ? backOut : cubicOut,
    css: (t: number, u: number) => {
      const offset = (reverse ? -direction : direction) * u;
      return `translate: ${offset * 150}%; rotate: ${offset * 15}deg; opacity: ${t}`;
    },
  });
}

export const deal = slide(-1);
export const discard = slide(1);
