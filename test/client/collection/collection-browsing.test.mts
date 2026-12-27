import { afterEach, describe, expect, it, vi } from "vitest";
import { SvelteMap } from "svelte/reactivity";
import { reviewIndex } from "#lib/catalog-view.ts";
import { CollectionBrowsing } from "#lib/kdm/collection/collection-browsing.svelte.ts";
import { collectionHash, type CollectionView } from "#lib/kdm/collection/url.ts";
import type { Catalog, EntryState } from "#lib/types/index.ts";

function fixture(count = 0, hash = "", initial?: CollectionView) {
  const data: Catalog = {
    content: {
      model: {
        name: "Lantern Knight",
        aliases: ["Tomorrow"],
        tags: ["monster-lion", "armor-kit", "armor-kit"],
        editions: [
          { id: "old", label: "Original", format: "physical", releaseWindow: "2018 Q2" },
          { id: "new", label: "New", format: "physical", releaseDate: "2025-07-01" },
        ],
      },
      core: { name: "Core", gameplay: true, tags: ["monster-lion"], releaseWindow: "2020" },
      included: {
        name: "Included model",
        tags: ["armor-kit"],
        editions: [
          { id: "old", label: "Original", format: "physical" },
          { id: "included", label: "Included", format: "physical", includedOnly: true, releaseWindow: "2027" },
        ],
      },
      ...Object.fromEntries(Array.from({ length: count }, (_, i) => [`model-${i}`, { name: `Model ${i}`, tags: ["model"] }])),
    },
    accessories: {
      dice: { name: "Dice", tags: ["dice"] },
      ...Object.fromEntries(Array.from({ length: count }, (_, i) => [`accessory-${i}`, { name: `Accessory ${i}`, tags: ["accessory"] }])),
    },
    bundles: { set: { name: "Set", tags: ["bundle"] } },
    homebrew: {},
    "included-only": { hidden: { name: "Hidden", tags: [] } },
  };
  const catalog = reviewIndex(data);
  const states = new SvelteMap<string, EntryState>();
  let url = new URL("https://example.test/kdm/collection/?keep=yes" + hash);
  const replace = vi.fn((view: CollectionView) => {
    url.hash = collectionHash.format(view);
  });
  const browsing = new CollectionBrowsing(
    catalog,
    (item, edition) => states.get(`${item}/${edition}`) ?? {},
    {
      current: () => collectionHash.read(url.hash),
      replace,
    },
    initial,
  );
  return {
    browsing,
    states,
    replace,
    get url() {
      return url;
    },
    get params() {
      return new URLSearchParams(url.hash.split("?")[1]);
    },
    navigate(hash: string) {
      url = new URL(`https://example.test/kdm/collection/${hash}`);
      browsing.restore(collectionHash.read(url.hash));
    },
  };
}

afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
});

describe("collection browsing", () => {
  it("restores sort-only links and removes the parameter when cycling back to gameplay", () => {
    const f = fixture(0, "#/content?sort=za");
    expect(f.browsing.visible[0].id).toBe("model");
    f.navigate("#/content?sort=az");
    expect(f.browsing.visible[0].id).toBe("core");
    expect(f.replace).not.toHaveBeenCalled();
    f.browsing.toggleTag("monster-lion");
    f.browsing.sortBy("newest");
    expect(f.url.hash).toBe("#/content?tag=monster-lion&sort=newest");
    f.browsing.clearSearch();
    expect(f.url.hash).toBe("#/content?sort=newest");
    f.browsing.sortBy("gameplay");
    expect(f.url.hash).toBe("");
    f.navigate("#/content?sort=oldest");
    f.navigate("");
    expect(f.browsing.sortOrder).toBe("gameplay");
  });

  it("sorts before batching and preserves filters when returning to gameplay order", () => {
    const { browsing } = fixture(205);
    browsing.sortBy("za");
    expect(browsing.visible[0].id).toBe("model-204");
    browsing.toggleTag("monster-lion");
    expect(browsing.visible.map((item) => item.id)).toEqual(["model", "core"]);
    browsing.sortBy("az");
    expect(browsing.visible.map((item) => item.id)).toEqual(["core", "model"]);
    browsing.clearSearch();
    browsing.sortBy("gameplay");
    expect(browsing.visible.slice(0, 3).map((item) => item.id)).toEqual(["core", "model", "included"]);
  });

  it("uses standalone releases in both directions and leaves items with only included dates last", () => {
    const { browsing } = fixture();
    for (const order of ["newest", "oldest"] as const) {
      browsing.sortBy(order);
      expect(browsing.visible.map((item) => item.id)).toEqual(["model", "core", "included"]);
    }
  });

  it("keeps commands bound when Svelte invokes them as callbacks", () => {
    vi.useFakeTimers();
    const { browsing } = fixture(205);
    const { setQuery, toggleTag, showMoreItems, clearSearch } = browsing;
    setQuery("model");
    showMoreItems();
    expect(browsing.visible).toHaveLength(200);
    toggleTag("model");
    expect(browsing.filtered).toHaveLength(205);
    expect(browsing.visible).toHaveLength(100);
    clearSearch();
    expect(browsing.query).toBe("");
    expect(browsing.selectedTags).toEqual([]);
    expect(browsing.visible).toHaveLength(100);
  });

  it("starts with a gameplay-first batch and caps the final batch without exposing included-only items", () => {
    const { browsing } = fixture(205);
    expect(browsing.category).toBe("content");
    expect(browsing.visible).toHaveLength(100);
    expect(browsing.visible.slice(0, 3).map((item) => item.id)).toEqual(["core", "model", "included"]);
    expect(browsing.panels.map((panel) => panel.id)).toEqual(["content"]);
    expect(browsing.nextCount).toBe(100);
    browsing.showMoreItems();
    expect(browsing.visible).toHaveLength(200);
    expect(browsing.nextCount).toBe(8);
    browsing.showMoreItems();
    browsing.showMoreItems();
    expect(browsing.visible).toHaveLength(208);
    expect(browsing.nextCount).toBe(0);
    expect(browsing.filtered.some((item) => item.id === "hidden")).toBe(false);
  });

  it("retains exact outgoing results and restores independent category batches after filters clear", () => {
    vi.useFakeTimers();
    const { browsing } = fixture(205);
    browsing.showMoreItems();
    browsing.setQuery("model");
    expect(browsing.visible).toHaveLength(100);
    browsing.showMoreItems();
    expect(browsing.visible).toHaveLength(200);
    const outgoing = browsing.visible;
    browsing.changeCategory("accessories");
    expect(browsing.panels.find((panel) => panel.id === "content")?.items).toEqual(outgoing);
    expect(browsing.panels.find((panel) => panel.id === "content")?.items[0]).toBe(outgoing[0]);
    expect(browsing.query).toBe("model");
    expect(browsing.visible).toEqual([]);
    browsing.clearSearch();
    expect(browsing.visible).toHaveLength(100);
    browsing.showMoreItems();
    const accessories = browsing.visible;
    browsing.changeCategory("bundles");
    expect(browsing.panels.find((panel) => panel.id === "accessories")?.items).toEqual(accessories);
    expect(browsing.visible.map((item) => item.id)).toEqual(["set"]);
    browsing.changeCategory("content");
    expect(browsing.query).toBe("");
    expect(browsing.visible).toHaveLength(200);
    browsing.toggleTag("model");
    expect(browsing.visible).toHaveLength(100);
    browsing.clearSearch();
    expect(browsing.visible).toHaveLength(200);
    browsing.changeCategory("accessories");
    expect(browsing.visible).toHaveLength(200);
  });

  it("batches broad searches while keeping counts and bulk ownership targets across all matches", () => {
    vi.useFakeTimers();
    const { browsing } = fixture(205);
    browsing.setQuery("model");
    expect(browsing.filtered).toHaveLength(207);
    expect(browsing.visible).toHaveLength(100);
    expect(browsing.tagCounts.get("model")).toBe(205);
    expect(browsing.latestUnowned).toHaveLength(207);
    expect(browsing.nextCount).toBe(100);
    browsing.showMoreItems();
    expect(browsing.visible).toHaveLength(200);
    expect(browsing.nextCount).toBe(7);
    browsing.showMoreItems();
    expect(browsing.visible).toEqual(browsing.filtered);
    expect(browsing.nextCount).toBe(0);
    browsing.setQuery(" MODEL ");
    expect(browsing.visible).toHaveLength(207);
    browsing.setQuery("accessory");
    expect(browsing.visible).toEqual([]);
    expect(browsing.nextCount).toBe(0);
    browsing.setQuery("model");
    expect(browsing.visible).toHaveLength(100);
    browsing.clearSearch();
    expect(browsing.visible).toHaveLength(100);
  });

  it("resets filtered batches for tag, status, and URL changes without losing reactive ownership", () => {
    const f = fixture(205);
    f.browsing.toggleTag("model");
    f.browsing.showMoreItems();
    expect(f.browsing.visible).toHaveLength(200);
    f.browsing.toggleTag("armor-kit");
    expect(f.browsing.visible).toEqual([]);
    f.browsing.removeLastTag();
    expect(f.browsing.visible).toHaveLength(100);
    for (let i = 0; i < 205; i++) f.states.set(`model-${i}/item`, { owned: true, wished: true });
    f.browsing.toggleStatus("owned");
    expect(f.browsing.filtered).toHaveLength(205);
    f.browsing.showMoreItems();
    expect(f.browsing.visible).toHaveLength(200);
    f.browsing.toggleStatus("wishlist");
    expect(f.browsing.visible).toHaveLength(100);
    f.states.set("model-0/item", { owned: true });
    expect(f.browsing.filtered).toHaveLength(204);
    expect(f.browsing.visible.some((item) => item.id === "model-0")).toBe(false);
    f.browsing.showMoreItems();
    f.browsing.changeCategory("content");
    expect(f.browsing.selectedTags).toEqual([]);
    expect(f.browsing.status).toBe("wishlist");
    expect(f.browsing.visible).toHaveLength(100);
    f.browsing.showMoreItems();
    f.navigate("#/content?tag=model");
    expect(f.browsing.visible).toHaveLength(100);
    f.browsing.clearSearch();
    expect(f.browsing.visible).toHaveLength(100);
  });

  it("restores URL filters in the destination category, deduplicating and rejecting unavailable tags without writing", () => {
    const f = fixture();
    f.navigate("#/accessories?q=%20Dice%20&tag=dice&tag=dice&tag=monster-lion&tag=missing");
    expect(f.browsing.category).toBe("accessories");
    expect(f.browsing.query).toBe(" Dice ");
    expect(f.browsing.selectedTags).toEqual(["dice"]);
    expect(f.browsing.filtered.map((item) => item.id)).toEqual(["dice"]);
    expect(f.replace).not.toHaveBeenCalled();
    f.navigate("#/included-only?tag=monster-lion&tag=dice");
    expect(f.browsing.category).toBe("content");
    expect(f.browsing.selectedTags).toEqual(["monster-lion"]);
    expect(f.browsing.filtered.map((item) => item.id)).toEqual(["core", "model"]);
  });

  it("combines normalized search with every selected tag and counts each tag once per matching item", () => {
    vi.useFakeTimers();
    const { browsing } = fixture();
    for (const query of ["  LANTERN  ", "Tomorrow", "model", "lion", "armor kit"]) {
      browsing.setQuery(query);
      expect(browsing.filtered.map((item) => item.id)).toContain("model");
    }
    browsing.setQuery("");
    browsing.toggleTag("monster-lion");
    expect(browsing.tagCounts.get("monster-lion")).toBe(2);
    expect(browsing.tagCounts.get("armor-kit")).toBe(1);
    browsing.toggleTag("armor-kit");
    expect(browsing.filtered.map((item) => item.id)).toEqual(["model"]);
    browsing.setQuery("core");
    expect(browsing.filtered).toEqual([]);
    expect(browsing.tagCounts.size).toBe(0);
    expect(browsing.nextCount).toBe(0);
  });

  it("reacts to ownership and wishlist changes on any edition and preserves status across categories", () => {
    const { browsing, states } = fixture();
    browsing.toggleStatus("owned");
    expect(browsing.filtered).toEqual([]);
    states.set("model/old", { owned: true });
    expect(browsing.filtered.map((item) => item.id)).toEqual(["model"]);
    states.set("model/old", { wished: true });
    expect(browsing.filtered).toEqual([]);
    browsing.toggleStatus("wishlist");
    expect(browsing.filtered.map((item) => item.id)).toEqual(["model"]);
    browsing.changeCategory("accessories");
    expect(browsing.status).toBe("wishlist");
    states.set("dice/item", { wished: true });
    expect(browsing.filtered.map((item) => item.id)).toEqual(["dice"]);
    browsing.toggleStatus("wishlist");
    expect(browsing.status).toBe("all");
    browsing.toggleStatus("owned");
    browsing.clearSearch();
    expect(browsing.status).toBe("all");
  });

  it("targets latest standalone unowned editions across all results, using stable and synthetic IDs", () => {
    const { browsing, states } = fixture(205);
    expect(browsing.latestUnowned).toHaveLength(208);
    expect(browsing.latestUnowned.slice(0, 3).map(({ item, edition }) => [item.id, edition.id])).toEqual([
      ["core", "item"],
      ["model", "new"],
      ["included", "old"],
    ]);
    states.set("included/old", { owned: true });
    expect(browsing.latestUnowned.some(({ item }) => item.id === "included")).toBe(false);
    states.set("model/old", { owned: true });
    expect(browsing.latestUnowned.some(({ item }) => item.id === "model")).toBe(true);
    states.set("model/new", { owned: true });
    expect(browsing.latestUnowned.some(({ item }) => item.id === "model")).toBe(false);
    browsing.toggleTag("monster-lion");
    expect(browsing.latestUnowned.map(({ item }) => item.id)).toEqual(["core"]);
    browsing.changeCategory("bundles");
    expect(browsing.latestUnowned.map(({ item, edition }) => [item.id, edition.id])).toEqual([["set", "bundle"]]);
  });

  it("debounces search writes while filtering immediately, then clears immediately without a trailing write", () => {
    vi.useFakeTimers();
    const f = fixture();
    f.browsing.setQuery("core");
    expect(f.browsing.filtered.map((item) => item.id)).toEqual(["core"]);
    vi.advanceTimersByTime(200);
    f.browsing.setQuery("Tomorrow");
    vi.advanceTimersByTime(249);
    expect(f.replace).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(f.params.get("q")).toBe("Tomorrow");
    f.browsing.setQuery("unfinished");
    const clear = f.browsing.clearSearch;
    clear();
    expect(f.params.has("q")).toBe(false);
    vi.runAllTimers();
    expect(f.replace).toHaveBeenCalledTimes(2);
    expect(f.url.searchParams.get("keep")).toBe("yes");
    expect(f.url.hash).toBe("");
  });

  it("cancels pending writes before navigation, on restoration, and on page disposal", () => {
    vi.useFakeTimers();
    const f = fixture();
    f.browsing.setQuery("pending");
    f.browsing.cancelPendingUrl();
    vi.runAllTimers();
    expect(f.replace).not.toHaveBeenCalled();
    f.browsing.setQuery("pending again");
    f.navigate("#/accessories?q=dice");
    vi.runAllTimers();
    expect(f.params.get("q")).toBe("dice");
    expect(f.replace).not.toHaveBeenCalled();
    f.browsing.setQuery("disposed");
    f.browsing.cancelPendingUrl();
    vi.runAllTimers();
    expect(f.replace).not.toHaveBeenCalled();
  });

  it("retains expanded search batches when its own hash update is observed", () => {
    vi.useFakeTimers();
    const f = fixture(205);
    f.browsing.setQuery("model");
    f.browsing.showMoreItems();
    vi.runAllTimers();
    f.browsing.restore(collectionHash.read(f.url.hash));
    expect(f.browsing.visible).toHaveLength(200);
    expect(f.replace).toHaveBeenCalledOnce();
  });

  it("keeps ownership and wishlist status out of links and ignores incoming status parameters", () => {
    const f = fixture();
    f.browsing.toggleStatus("owned");
    expect(f.replace).not.toHaveBeenCalled();
    f.browsing.changeCategory("accessories");
    expect(f.url.hash).toBe("#/accessories");
    f.navigate("#/content?status=wishlist");
    expect(f.browsing.status).toBe("owned");
    f.browsing.toggleStatus("wishlist");
    expect(f.replace).toHaveBeenCalledOnce();
  });

  it("writes normalized category routes and tag parameters immediately and avoids redundant replacements", () => {
    vi.useFakeTimers();
    const f = fixture();
    f.navigate("?keep=yes#/content?tag=monster-lion&tag=monster-lion&tag=missing");
    f.browsing.setQuery("Tomorrow");
    f.browsing.toggleTag("armor-kit");
    expect(collectionHash.read(f.url.hash).category).toBe("content");
    expect(f.params.getAll("tag")).toEqual(["monster-lion", "armor-kit"]);
    expect(f.params.get("q")).toBe("Tomorrow");
    vi.runAllTimers();
    expect(f.replace).toHaveBeenCalledTimes(1);
    f.browsing.changeCategory("accessories");
    expect(f.url.hash).toMatch(/^#\/accessories\?/);
    expect(f.params.get("q")).toBe("Tomorrow");
    expect(f.params.has("tag")).toBe(false);
    expect(f.url.searchParams.get("keep")).toBe("yes");
    expect(f.url.hash).toBe("#/accessories?q=Tomorrow");
    f.browsing.changeCategory("accessories");
    f.browsing.toggleTag("monster-lion");
    expect(f.replace).toHaveBeenCalledTimes(2);
  });

  it("preserves a pending search across category changes and filters each destination immediately", () => {
    vi.useFakeTimers();
    const f = fixture();
    f.browsing.setQuery(" Dice ");
    f.browsing.changeCategory("accessories");
    expect(f.browsing.query).toBe(" Dice ");
    expect(f.browsing.filtered.map((item) => item.id)).toEqual(["dice"]);
    expect(f.params.get("q")).toBe(" Dice ");
    expect(f.url.hash).toMatch(/^#\/accessories\?/);
    f.browsing.changeCategory("content");
    expect(f.browsing.query).toBe(" Dice ");
    expect(f.browsing.filtered).toEqual([]);
    expect(f.params.get("q")).toBe(" Dice ");
    expect(collectionHash.read(f.url.hash).category).toBe("content");
    vi.runAllTimers();
    expect(f.replace).toHaveBeenCalledTimes(2);
  });

  it("accepts tag IDs and display labels once, removes the last tag, and ignores unmatched queries", () => {
    vi.useFakeTimers();
    const f = fixture();
    f.browsing.setQuery(" LION ");
    expect(f.browsing.acceptTagQuery()).toBe(true);
    expect(f.browsing.query).toBe("");
    expect(f.browsing.selectedTags).toEqual(["monster-lion"]);
    f.browsing.setQuery("monster-lion");
    expect(f.browsing.acceptTagQuery()).toBe(true);
    expect(f.browsing.selectedTags).toEqual(["monster-lion"]);
    f.browsing.setQuery("armor kit");
    expect(f.browsing.acceptTagQuery()).toBe(true);
    expect(f.browsing.selectedTags).toEqual(["monster-lion", "armor-kit"]);
    f.browsing.removeLastTag();
    expect(f.params.getAll("tag")).toEqual(["monster-lion"]);
    f.browsing.setQuery("unmatched");
    expect(f.browsing.acceptTagQuery()).toBe(false);
    expect(f.browsing.query).toBe("unmatched");
    f.browsing.cancelPendingUrl();
  });
});

describe("initial and exact item browsing", () => {
  it("seeds only the explicit initial filtered category, without hidden default cards", () => {
    const { browsing } = fixture(205, "", collectionHash.read("#/accessories?q=dice&tag=dice&tag=missing"));
    expect(browsing.category).toBe("accessories");
    expect(browsing.selectedTags).toEqual(["dice"]);
    expect(browsing.panels.map(({ id, items }) => [id, items.map((item) => item.id)])).toEqual([["accessories", ["dice"]]]);
  });

  it("initializes exact item mode before retaining any results and ignores conflicting filters", () => {
    const { browsing, states } = fixture(205, "#/content/model?q=core&tag=missing");
    expect(browsing.itemId).toBe("model");
    expect(browsing.isItemView).toBe(true);
    expect(browsing.missingItem).toBe(false);
    expect(browsing.query).toBe("");
    expect(browsing.selectedTags).toEqual([]);
    expect(browsing.panels.flatMap(({ items }) => items.map(({ id }) => id))).toEqual(["model"]);
    expect(browsing.latestUnowned.map(({ item }) => item.id)).toEqual(["model"]);
    expect(browsing.nextCount).toBe(0);
    states.set("model/new", { owned: true });
    expect(browsing.visible.map(({ id }) => id)).toEqual(["model"]);
    expect(browsing.latestUnowned).toEqual([]);
  });

  it.each(["#/content/Model", "#/accessories/model", "#/content/hidden", "#/content/"])(
    "keeps invalid or missing item %s empty",
    (hash) => {
      const { browsing } = fixture(205, hash);
      expect(browsing.isItemView).toBe(true);
      expect(browsing.missingItem).toBe(true);
      expect(browsing.filtered).toEqual([]);
      expect(browsing.latestUnowned).toEqual([]);
      expect(browsing.nextCount).toBe(0);
      expect(browsing.panels.flatMap(({ items }) => items)).toEqual([]);
      browsing.changeCategory(browsing.category);
      expect(browsing.isItemView).toBe(false);
      expect(browsing.visible.length).toBeGreaterThan(0);
    },
  );

  it("cancels pending search and clears local filters on entering an item", () => {
    vi.useFakeTimers();
    const f = fixture();
    f.browsing.toggleStatus("owned");
    f.browsing.toggleTag("monster-lion");
    f.browsing.setQuery("pending");
    f.navigate("#/accessories/dice?q=ignored&tag=dice");
    vi.runAllTimers();
    expect(f.browsing.status).toBe("all");
    expect(f.browsing.query).toBe("");
    expect(f.browsing.selectedTags).toEqual([]);
    expect(f.browsing.visible.map(({ id }) => id)).toEqual(["dice"]);
    expect(f.url.hash).toBe("#/accessories/dice?q=ignored&tag=dice");
  });

  it.each(["search", "tag", "status", "category", "clear"] as const)("exits item mode through %s and replaces its URL", (action) => {
    vi.useFakeTimers();
    const f = fixture(0, "#/content/model");
    if (action === "search") f.browsing.setQuery("core");
    if (action === "tag") f.browsing.toggleTag("monster-lion");
    if (action === "status") f.browsing.toggleStatus("owned");
    if (action === "category") f.browsing.changeCategory(f.browsing.category);
    if (action === "clear") f.browsing.clearSearch();
    vi.runAllTimers();
    expect(f.browsing.isItemView).toBe(false);
    expect(collectionHash.read(f.url.hash).itemId).toBeUndefined();
    expect(f.replace).toHaveBeenCalledOnce();
  });
});
