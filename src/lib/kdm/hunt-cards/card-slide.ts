import { backOut, cubicOut } from "svelte/easing";
import { prefersReducedMotion } from "svelte/motion";

function slide(direction: -1 | 1) {
  return (_node: Element) => ({
    duration: prefersReducedMotion.current ? 0 : 500,
    easing: direction === -1 ? backOut : cubicOut,
    css: (t: number, u: number) => `translate: ${direction * u * 150}%; rotate: ${direction * u * 15}deg; opacity: ${t}`,
  });
}

export const deal = slide(-1);
export const discard = slide(1);
