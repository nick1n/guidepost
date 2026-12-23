type Options = {
  history: {
    isOpen: () => boolean;
    open: () => Promise<unknown>;
    back: () => void;
    navigate: (href: string) => Promise<unknown>;
  };
  onchange: (open: boolean) => void;
  report: (message: string) => void;
};

/** Coordinates the drawer's history entry, focus, and browser resources. */
export class MenuSession {
  #options: Options;
  #dialog: HTMLDialogElement | undefined;
  #placement: HTMLElement | undefined;
  #open = false;
  #opening = false;
  #closing = false;
  #destination: (() => unknown) | undefined;
  #returnFocus: HTMLElement | undefined;
  #unlock: (() => void) | undefined;
  #generation = 0;

  constructor(options: Options) {
    this.#options = options;
  }

  attach = (dialog: HTMLDialogElement, placement: HTMLElement) => {
    this.#dialog = dialog;
    this.#placement = placement;
    const window = dialog.ownerDocument.defaultView!;
    const onclick = (event: MouseEvent) => {
      if (!this.#open || event.defaultPrevented || dialog.ownerDocument.querySelector("dialog:modal")) return;
      // Icon changes can detach the original target before this window listener runs.
      // The dispatch path still identifies the button or drawer that received the click.
      const path = event.composedPath();
      const trigger = this.#trigger();
      if (!path.includes(dialog) && (!trigger || !path.includes(trigger))) this.close();
    };
    const onkeydown = (event: KeyboardEvent) => {
      if (
        event.key !== "Escape" ||
        !this.#open ||
        event.defaultPrevented ||
        event.repeat ||
        event.isComposing ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        dialog.ownerDocument.querySelector("dialog:modal")
      )
        return;
      event.preventDefault();
      this.close();
    };
    window.addEventListener("resize", this.#dock);
    window.addEventListener("keydown", onkeydown);
    window.addEventListener("click", onclick);
    // An open history entry can survive an app update and reload.
    this.synchronize(this.#options.history.isOpen(), false);
    return () => {
      this.#generation++;
      window.removeEventListener("resize", this.#dock);
      window.removeEventListener("keydown", onkeydown);
      window.removeEventListener("click", onclick);
      dialog.close();
      this.#release();
      this.#dialog = undefined;
      this.#placement = undefined;
      this.#open = false;
      this.#opening = false;
      this.#closing = false;
      this.#destination = undefined;
      this.#returnFocus = undefined;
      this.#options.onchange(false);
    };
  };

  open = async () => {
    const dialog = this.#dialog;
    if (!dialog || this.#opening || this.#closing || this.#open || this.#options.history.isOpen()) return;
    this.#opening = true;
    const generation = this.#generation;
    const active = dialog.ownerDocument.activeElement;
    this.#returnFocus = active && "focus" in active ? (active as HTMLElement) : undefined;
    try {
      await this.#options.history.open();
    } catch {
      if (generation === this.#generation) this.#options.report("The menu could not be opened. Please try again.");
    } finally {
      if (generation === this.#generation) this.#opening = false;
    }
  };

  close = () => {
    if (!this.#dialog || !this.#options.history.isOpen()) return false;
    if (this.#closing) return true;
    this.#closing = true;
    this.#options.history.back();
    return true;
  };

  navigate = (event: MouseEvent, href: string) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    this.navigateTo(() => this.#options.history.navigate(href));
  };

  navigateTo = (action: () => unknown) => {
    this.#destination = action;
    this.close();
  };

  synchronize(open: boolean, focusTrigger = true) {
    const dialog = this.#dialog;
    if (!dialog) return;
    const wasOpen = this.#open;
    this.#open = open;
    if (open) {
      if (!wasOpen) {
        this.#lock();
        this.#options.onchange(true);
        dialog.show();
        if (focusTrigger) this.#trigger()?.focus({ preventScroll: true });
      }
      this.#dock();
      return;
    }

    dialog.close();
    this.#release();
    this.#closing = false;
    this.#options.onchange(false);
    const destination = this.#destination;
    this.#destination = undefined;
    if (destination) {
      void this.#navigate(destination);
    } else if (wasOpen) {
      const trigger = this.#returnFocus?.isConnected ? this.#returnFocus : this.#trigger();
      const generation = this.#generation;
      queueMicrotask(() => {
        if (generation === this.#generation && !this.#open) {
          trigger?.focus({ preventScroll: true });
        }
      });
    }
    this.#returnFocus = undefined;
  }

  async #navigate(action: () => unknown) {
    const generation = this.#generation;
    try {
      await action();
    } catch {
      if (generation === this.#generation) this.#options.report("The page could not be opened. Please try again.");
    }
  }

  #trigger() {
    return this.#dialog?.ownerDocument.querySelector<HTMLElement>("[data-menu-trigger]") ?? undefined;
  }

  #dock = () => {
    const dialog = this.#dialog;
    const placement = this.#placement;
    if (!dialog || !placement || !this.#open) return;
    const { innerWidth, innerHeight } = dialog.ownerDocument.defaultView!;
    const bounds = placement.getBoundingClientRect();
    const right = Number.parseFloat(placement.style.right) || 0;
    const bottom = Number.parseFloat(placement.style.bottom) || 0;
    // Correct the current bounds so clearing old offsets does not force layout during opening.
    placement.style.right = `${right + (bounds.right - innerWidth)}px`;
    placement.style.bottom = `${bottom + (bounds.bottom - innerHeight)}px`;
    placement.style.setProperty("--viewport-width", `${innerWidth}px`);
  };

  #lock() {
    const document = this.#dialog!.ownerDocument;
    const window = document.defaultView!;
    const root = document.documentElement;
    const overflow = root.style.overflow;
    const gutter = root.style.scrollbarGutter;
    // Keep the visible scrollbar's space when locking a scrolling page.
    if (window.innerWidth > root.clientWidth && window.getComputedStyle(root).scrollbarGutter === "auto") {
      root.style.scrollbarGutter = "stable";
    }
    root.style.overflow = "hidden";
    this.#unlock = () => {
      root.style.overflow = overflow;
      root.style.scrollbarGutter = gutter;
    };
  }

  #release() {
    this.#unlock?.();
    this.#unlock = undefined;
  }
}
