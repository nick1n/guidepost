import { page } from "$app/state";
import { Cause, Effect } from "effect";
import { createContext, onMount, untrack } from "svelte";
import { navigate, type NavigationError } from "./navigate.ts";

type Codec<Value> = { read: (hash: string) => Value; format: (value: Value) => string };
type Run = (operation: Effect.Effect<void, NavigationError>) => void;
type Browser = {
  current: () => URL;
  state?: () => App.PageState;
  replace: (url: URL, state?: App.PageState) => Effect.Effect<void, NavigationError>;
  run: Run;
};
type Request = { scope: string };

function pageScope(url: URL) {
  return `${url.origin}${url.pathname}${url.search}`;
}

function matchesPageState(state: App.PageState, patch?: App.PageState) {
  return Object.entries(patch ?? {}).every(([key, value]) => Reflect.get(state, key) === value);
}

/** One URL owner per app, including edits made inside the menu's separate history entry. */
export class HashNavigation {
  #browser: Browser;
  #hash = $state<string>();
  #incoming = $state.raw<{ url: URL; state: App.PageState }>();
  #scope: string | undefined;
  #replacementState: App.PageState | undefined;
  #pathname: string | undefined;
  #menuOpen = false;
  #pending: Request | undefined;

  constructor(browser: Browser) {
    this.#browser = browser;
  }

  get hash() {
    return this.#hash;
  }

  get incoming() {
    return this.#incoming;
  }

  #read(url: URL) {
    const scope = pageScope(url);
    if (scope === this.#scope && url.hash === this.#hash) {
      // The framework can restore history state after the browser's hashchange event.
      const incoming = this.#incoming;
      const state = this.#browser.state?.();
      const ownReplacement = this.#replacementState && state && matchesPageState(state, this.#replacementState);
      if (incoming?.url.href === url.href && state && incoming.state !== state && !ownReplacement) {
        this.#incoming = { url: incoming.url, state };
      }
      return;
    }
    this.#scope = scope;
    this.#hash = url.hash;
    this.#replacementState = undefined;
    this.#incoming = { url, state: this.#browser.state?.() ?? {} };
  }

  /** A newly mounted page must read its own URL, without superseding an optimistic replacement on that page. */
  synchronize() {
    const current = this.#browser.current();
    if (!this.#pending || pageScope(current) !== this.#pending.scope) {
      this.#pending = undefined;
      this.#read(current);
    }
  }

  replace(next: string, state?: App.PageState) {
    const current = this.#browser.current();
    const url = new URL(current);
    url.hash = next;
    this.#hash = url.hash;
    if (url.href === current.href && !this.#pending && matchesPageState(this.#browser.state?.() ?? {}, state)) return;
    this.#replacementState = state;
    const request = { scope: pageScope(current) };
    this.#pending = request;
    this.#browser.run(this.#settle(url, request, state));
  }

  #settle = Effect.fn("HashNavigation.settle")({ self: this }, function (url: URL, request: Request, state?: App.PageState) {
    if (this.#pending !== request) return Effect.void;
    return this.#browser.replace(url, state).pipe(
      Effect.catchCause((cause) => {
        if (Cause.hasInterrupts(cause) || Cause.hasDies(cause) || this.#pending === request) return Effect.failCause(cause);
        return Effect.void;
      }),
      Effect.ensuring(
        Effect.sync(() => {
          if (this.#pending !== request) return;
          this.#pending = undefined;
          this.#hash = this.#browser.current().hash;
        }),
      ),
    );
  });

  restore(url: URL, menuOpen: boolean) {
    const current = this.#browser.current();
    const retain = this.#menuOpen && !menuOpen && this.#pathname === url.pathname && url.pathname === current.pathname;
    this.#menuOpen = menuOpen;
    this.#pathname = current.pathname;
    if (retain) this.replace(this.#hash ?? "", this.#replacementState);
    // SvelteKit can retain an earlier shallow URL after a native hash change.
    else this.synchronize();
  }

  hashChanged() {
    // Shallow menu dismissal restores framework state after the native hash event.
    if (!this.#menuOpen) {
      this.#pending = undefined;
      this.#read(this.#browser.current());
    }
  }
}

export function createHashNavigation(run: Run) {
  const navigation = new HashNavigation({
    current: () => new URL(window.location.href),
    state: () => page.state,
    replace: (url, state) =>
      navigate(url.href, "The page link could not be updated. Please try again.", {
        shallow: true,
        replace: true,
        state: { ...page.state, ...state },
        persistState: Boolean(state || page.state.siteMenu),
      }),
    run,
  });
  let mounted = $state(false);

  // SvelteKit restores shallow history without navigation hooks. Observe its URL and state together.
  $effect(() => {
    const url = page.shallow?.url ?? page.url;
    const open = Boolean(page.state.siteMenu);
    if (mounted) untrack(() => navigation.restore(new URL(url.href), open));
  });

  onMount(() => {
    mounted = true;
    navigation.restore(new URL(window.location.href), Boolean(page.state.siteMenu));
    const onhashchange = () => navigation.hashChanged();
    window.addEventListener("hashchange", onhashchange);
    return () => window.removeEventListener("hashchange", onhashchange);
  });
  return navigation;
}

export const [getHashNavigation, setHashNavigation] = createContext<HashNavigation>();

/** Each page supplies its codec; commands replace only the hash without resetting focus or scroll. */
export function createHashRoute<Value>(codec: Codec<Value>) {
  const navigation = getHashNavigation();
  const value = $derived(codec.read(navigation.hash ?? ""));
  return {
    get ready() {
      return navigation.hash !== undefined;
    },
    get value() {
      return value;
    },
    get incoming() {
      return navigation.incoming;
    },
    synchronize() {
      navigation.synchronize();
    },
    replace(next: Value, state?: App.PageState) {
      return navigation.replace(codec.format(next), state);
    },
  };
}
