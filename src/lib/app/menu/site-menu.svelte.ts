import { createContext, type Snippet } from "svelte";
import type { MenuSession } from "./menu-session.ts";

export type PageMenu = {
  launcher?: "navbar" | "overlay";
  title?: string;
  children?: Snippet<[{ main: boolean; panel: boolean; open: Noop; back: Noop }]>;
  settings?: Snippet<[MenuSession["navigate"]]>;
};

export class SiteMenu {
  open = $state(false);
  updateAvailable = $state(false);
  checkingForUpdates = $state(false);
  onopen: (view?: "page") => void = () => {};
  onclose: Noop = () => {};
  onback = $state<Noop | undefined>();
  page = $state.raw<PageMenu>();
  // During navigation the outgoing page's cleanup can still see its old reactive snapshot.
  #owner?: PageMenu;

  registerPage(page: PageMenu) {
    this.#owner = page;
    this.page = page;
    return () => {
      if (this.#owner !== page) return;
      this.#owner = undefined;
      this.page = undefined;
    };
  }

  register(actions: { open: SiteMenu["onopen"]; close: Noop }) {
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
