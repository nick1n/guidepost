import type { Catalog } from "#lib/types/index.ts";
import { expect, it, vi } from "vitest";
import { render } from "svelte/server";
import { Parser } from "htmlparser2";
import { reviewIndex } from "#lib/catalog-view.ts";
import CollectionCard from "#lib/kdm/collection/ui/CollectionCard.svelte";
import { collectionKey } from "#lib/types/collection.ts";
import type { Collection } from "#lib/kdm/collection/state/collection.svelte.ts";
import data from "#static/kdm/catalog/data.json";

const context = await vi.hoisted(async () => {
  const { createHash } = await import("node:crypto");
  const { resolve } = await import("node:path");
  const filename = resolve("src/lib/kdm/collection/ui/CollectionCard.svelte").replaceAll("\\", "/");
  const hash = createHash("sha256").update(filename).digest("hex").slice(0, 8);
  return { stylesheet: `/src/lib/kdm/collection/ui/__uno_CollectionCard_${hash}.svelte.css` };
});
let collection: Pick<Collection, "catalog" | "state" | "canWrite" | "getEdition" | "coverage">;
vi.mock("#lib/kdm/collection/state/collection.svelte.ts", () => ({ getCollection: () => collection }));
vi.mock("#lib/app/actions.ts", () => ({ getActions: () => ({ run: vi.fn() }) }));
vi.mock("#lib/kdm/collection/state/copy-number-edits.svelte.ts", () => ({
  getCopyNumberEdits: () => ({ value: () => undefined, flush: vi.fn() }),
}));
vi.mock("#lib/app/preferences/date-preferences.svelte.ts", async (importOriginal) => {
  const actual = await importOriginal<typeof import("#lib/app/preferences/date-preferences.svelte.ts")>();
  const { AppPreferences } = await import("#lib/app/preferences/preferences.svelte.ts");
  const dates = new actual.DatePreferences(new AppPreferences());
  return { ...actual, getDatePreferences: () => dates };
});
// SSR assertions do not need UnoCSS output. Its shared virtual CSS cache can miss entries across Vitest projects.
vi.mock(context.stylesheet, () => ({}));

it("checks only the physical edition supplied by an owned product", () => {
  const data: Catalog = {
    content: {
      core: {
        name: "Core",
        tags: [],
        editions: [
          { id: "old", label: "1.5", format: "physical" },
          { id: "new", label: "1.6", format: "physical" },
        ],
      },
      box: { name: "Box", tags: [], includes: [{ item: "core", editionId: "old" }] },
    },
    accessories: {},
    bundles: {},
    homebrew: {},
    "included-only": {},
  };
  const catalog = reviewIndex(data);
  const snapshot = { [collectionKey("box", "item")]: { owned: true }, [collectionKey("core", "new")]: { wished: true } };
  collection = {
    catalog,
    state: snapshot,
    canWrite: true,
    getEdition: (_item: string, edition: string) => (edition === "new" ? { wished: true } : {}),
    coverage: catalog.coverage(snapshot),
  };
  const { body } = render(CollectionCard, {
    props: {
      item: catalog.entries[0],
      ready: true,
      collapsed: false,
      selectedTags: [],
      observe: () => {},
      onToggle: () => {},
      onHold: () => "",
      onTagClick: () => {},
      onShopListing: () => {},
      onShopListingHover: () => {},
    },
  });
  const controls = new Map<string, Record<string, string>>();
  new Parser({
    onopentag: (_name, attributes) => {
      if (attributes["aria-label"]) controls.set(attributes["aria-label"], attributes);
    },
  }).end(body);
  expect(controls.get("Mark Core, 1.5 missing")).toHaveProperty("checked");
  expect(controls.get("Ownership of Core")?.["aria-pressed"]).toBe("true");
  expect(controls.get("Have Core, 1.6")).not.toHaveProperty("checked");
  expect(controls.get("Have Core, 1.6")).not.toHaveProperty("indeterminate");
  expect(controls.get("Wishlist Core, 1.6")).not.toHaveProperty("disabled");
  expect(controls.get("Wishlist Core, 1.6")?.["aria-pressed"]).toBe("true");
  expect(controls.get("View Core, 1.5")?.["aria-pressed"]).toBe("true");
});

it("checks the Core Sim edition when a physical Simulator key supplies it", () => {
  const catalog = reviewIndex(data as Catalog);
  const item = catalog.byId.get("core")!;
  const snapshot = { [collectionKey("kingdom-death-simulator", "master-dwelling-key")]: { owned: true } };
  collection = {
    catalog,
    state: snapshot,
    canWrite: true,
    getEdition: () => ({}),
    coverage: catalog.coverage(snapshot),
  };
  const { body } = render(CollectionCard, {
    props: {
      item,
      ready: true,
      collapsed: false,
      selectedTags: [],
      observe: () => {},
      onToggle: () => {},
      onHold: () => "",
      onTagClick: () => {},
      onShopListing: () => {},
      onShopListingHover: () => {},
    },
  });
  const controls = new Map<string, Record<string, string>>();
  new Parser({
    onopentag: (_name, attributes) => {
      if (attributes["aria-label"]) controls.set(attributes["aria-label"], attributes);
    },
  }).end(body);
  expect(controls.get("Mark Kingdom Death: Monster, Sim missing")).toHaveProperty("checked");
  expect(controls.get("Ownership of Kingdom Death: Monster")?.["aria-pressed"]).toBe("true");
  expect(controls.get("View Kingdom Death: Monster, Sim, includes gameplay")?.["aria-pressed"]).toBe("true");
  expect(controls.get("Wishlist Kingdom Death: Monster, Sim")).toHaveProperty("disabled");
  expect(controls.get("Have Kingdom Death: Monster, 1.6")).not.toHaveProperty("checked");
  expect(controls.get("View shop listing for Kingdom Death: Monster, 1.6")?.["aria-haspopup"]).toBe("dialog");
  expect(controls.get("View shop listing for Kingdom Death: Monster, Sim")?.["aria-haspopup"]).toBe("dialog");
  expect(controls.has("View shop listing for Kingdom Death: Monster, 1.5")).toBe(false);
});
