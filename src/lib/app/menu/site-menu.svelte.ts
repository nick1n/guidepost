import { createContext } from "svelte";

type CardFiles = {
  readonly ready: boolean;
  readonly importing: boolean;
  readonly exporting: boolean;
  import: Noop;
  export: Noop;
};

export class SiteMenu {
  open = $state(false);
  updateAvailable = $state(false);
  checkingForUpdates = $state(false);
  onopen: Noop = () => {};
  onclose: Noop = () => {};
  onback = $state<Noop | undefined>();
  cardFiles = $state.raw<CardFiles>();

  registerCardFiles(files: CardFiles) {
    this.cardFiles = files;
    return () => {
      if (this.cardFiles === files) this.cardFiles = undefined;
    };
  }

  register(actions: { open: Noop; close: Noop }) {
    this.onopen = actions.open;
    this.onclose = actions.close;
    return () => {
      if (this.onopen === actions.open) {
        this.onopen = () => {};
        this.onclose = () => {};
        this.onback = undefined;
      }
    };
  }
}

export const [getSiteMenu, setSiteMenu] = createContext<SiteMenu>();
