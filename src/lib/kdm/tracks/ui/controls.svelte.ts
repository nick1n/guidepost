import type { getSiteMenu } from "#lib/app/menu/site-menu.svelte.ts";
import type { Track, TracksGame } from "../game.svelte.ts";

export class TrackControls {
  constructor(
    readonly game: TracksGame,
    readonly menu: ReturnType<typeof getSiteMenu>,
  ) {}

  shuffleRequest = $state<Track>();
  get available() {
    return this.game.ready && !this.game.busy && !this.game.error;
  }

  // Preserve pointer capture during a shuffle and keep controls steady behind dialogs.
  get enabled() {
    const { ready, busy, panel, error } = this.game;
    return ready && (!busy || !!panel || !!this.shuffleRequest) && !error;
  }

  blocked() {
    return this.menu.open || !!this.game.panel || !!document.querySelector("dialog[open]");
  }

  canUseShortcut(event?: KeyboardEvent) {
    if (event && (event.defaultPrevented || event.repeat || event.altKey || event.metaKey || event.isComposing)) return false;
    const target = event?.target ?? document.activeElement;
    return !this.blocked() && !(target instanceof Element && target.closest("input, textarea, select, [contenteditable]"));
  }

  cardButton = $state<HTMLButtonElement>();
  flipDirection: "left" | "right" | undefined;

  flip(direction?: "left" | "right") {
    const game = this.game;
    if (!game.card || !this.available || !this.cardButton || this.cardButton.disabled || this.cardButton.closest("[inert]")) return;
    this.flipDirection = direction;
    if (game.face !== "front") game.setFace("front");
    else game.setFace(game.card.reverse ? "reverse" : "back");
  }
}
