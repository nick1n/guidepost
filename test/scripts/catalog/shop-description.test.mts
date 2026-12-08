import { describe, expect, it } from "vitest";
import { mkdtemp, rmdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { linkShopDescriptionUrls, shopDescription, withoutShopBoilerplate } from "#scripts/catalog/shop-description.mts";
import {
  buildShopListings,
  mergeShopListings,
  planShopListingPublication,
  syncShopDescriptionReferences,
} from "#scripts/catalog/shop-listings.mts";
import type { Catalog } from "#scripts/catalog/types.mts";

const taxHeading = "<b>VAT &amp; INTERNATIONAL TAX</b>";
const taxNotice =
  "Price does not include VAT or local taxes for regions outside of the United States. " +
  "For international customers, please note that we are not responsible for any import duties, handling/processing fees from parcel carriers, or customs charges. " +
  "Any such fees incurred to receive your package are not covered by us. Please consult your country’s customs policy for more information.";

describe("shop descriptions", () => {
  it("preserves the shop's headings, line breaks, emphasis, links, and nested lists", () => {
    const html =
      '<h6>Contents</h6><p><b>Two</b><br><i>models</i> &amp; equipment</p><ul><li>Gear<ul><li><a href="/pages/gear">Rules</a></li></ul></li></ul>';

    expect(shopDescription(html, "sample")).toBe(
      "<h3>Contents</h3><p><strong>Two</strong><br><em>models</em> &amp; equipment</p>" +
        '<ul><li>Gear<ul><li><a href="https://shop.kingdomdeath.com/pages/gear" target="_blank" rel="noreferrer">Rules</a></li></ul></li></ul>',
    );
  });

  it("keeps simulator notices while stripping source styles, unsafe URLs, and active markup", () => {
    const html =
      '<div class="kds-info" style="color: white" onclick="ignored()"><p id="title">Digital edition</p></div>' +
      '<p><a href="jav&#x61;script:ignored()">Unsafe link</a> &lt;script&gt;</p><script>ignored()</script>' +
      "<p><img><br></p><svg><foreignObject><p>Ignored</p></foreignObject></svg>";

    expect(shopDescription(html, "sample")).toBe(
      '<div class="simulator-notice"><p>Digital edition</p></div><p>Unsafe link &lt;script&gt;</p>',
    );
  });

  it("repairs encoded shop breadcrumbs and discards empty formatting", () => {
    const html =
      "<p> </p><div><strong></strong><br></div>" +
      '<a href="%20https://shop.kingdomdeath.com%20%E2%80%BA%20products%20%E2%80%BA%20example">Product</a>';

    expect(shopDescription(html, "sample")).toBe(
      '<a href="https://shop.kingdomdeath.com/products/example" target="_blank" rel="noreferrer">Product</a>',
    );
  });

  it("links plain URLs while preserving punctuation, entities, and existing anchors", () => {
    const html =
      "<p>See (https://example.com/page_(mini)?a=1&amp;b=2), or <em>www.example.org/help</em>. " +
      '<a href="https://example.net/" target="_blank" rel="noreferrer">https://example.net/</a></p>';
    const linked =
      '<p>See (<a href="https://example.com/page_(mini)?a=1&amp;b=2" target="_blank" rel="noreferrer">' +
      'https://example.com/page_(mini)?a=1&amp;b=2</a>), or <em><a href="https://www.example.org/help" target="_blank" rel="noreferrer">' +
      'www.example.org/help</a></em>. <a href="https://example.net/" target="_blank" rel="noreferrer">https://example.net/</a></p>';

    expect(linkShopDescriptionUrls(html, "sample")).toBe(linked);
    expect(linkShopDescriptionUrls(linked, "sample")).toBe(linked);
  });

  it("uses the existing link policy for plain URLs", () => {
    const html = "<p>https://user@example.org, http://example.org, test@www.example.org, http://shop.kingdomdeath.com/products/item.</p>";

    expect(linkShopDescriptionUrls(html, "sample")).toBe(
      '<p>https://user@example.org, http://example.org, test@www.example.org, <a href="https://shop.kingdomdeath.com/products/item" ' +
        'target="_blank" rel="noreferrer">http://shop.kingdomdeath.com/products/item</a>.</p>',
    );
  });

  it("removes tax policy embedded in a product list without losing the list item", () => {
    const html = `<ul><li>Matte art print<br><br>${taxHeading}<br><em>${taxNotice}</em></li></ul>`;

    expect(withoutShopBoilerplate(html, "sample")).toBe("<ul><li>Matte art print</li></ul>");
  });

  it("removes a tax policy split across headings and keeps the copy that follows", () => {
    const [first, rest] = taxNotice.split(" outside");
    const html =
      `<h3>${first}</h3><h3><em>outside${rest}</em></h3>` +
      '<div class="simulator-notice">Digital edition</div><p>Accept the blood tax.</p>';

    expect(withoutShopBoilerplate(html, "sample")).toBe('<div class="simulator-notice">Digital edition</div><p>Accept the blood tax.</p>');
  });

  it("removes the Simulator purchase notice while retaining product-specific copy in the same block", () => {
    const html =
      '<div class="simulator-notice"><p>THIS IS A DIGITAL PRODUCT BUNDLE. THIS IS NOT A PHYSICAL PRODUCT!</p>' +
      "<p><strong>KD: Simulator</strong> is required to play. You must log in to your Simulator account to purchase this product. " +
      "Once your order is complete, your simulator products will be delivered to your Dwelling. " +
      "This bundle includes three expansion keys.</p></div>";

    expect(withoutShopBoilerplate(html, "sample")).toBe(
      '<div class="simulator-notice"><p> This bundle includes three expansion keys.</p></div>',
    );
  });

  it("removes the alternate Simulator checkout notice outside a callout", () => {
    const html =
      "<p>THIS IS NOT A PHYSICAL ITEM!</p>" +
      "<p><strong>KDS access is required to play.</strong> When you checkout with this, you will be required&nbsp;to log into your KDS account. " +
      "After its purchase it will be delivered to your Dwelling in-game.</p><p>The Gorm enters the Dwelling!</p>";

    expect(withoutShopBoilerplate(html, "sample")).toBe("<p>The Gorm enters the Dwelling!</p>");
  });
});

it("uses the last observation of a handle when shop pages overlap", () => {
  const first = { handle: "example", title: "Original title", description: "<p>Original description</p>" };
  const last = { handle: "example", title: "Updated title", description: "<p>Updated description</p>" };
  const { snapshot } = buildShopListings([first, last], "2026-10-06T00:00:00Z");

  expect(snapshot.listings).toEqual({ example: { title: "Updated title", html: "<p>Updated description</p>" } });
});

it("cleans existing history and only saves a previous version when product copy changes", () => {
  const title = "Example";
  const notice = `<p>${taxHeading}<br>${taxNotice}</p>`;
  const original = "<p>Original copy https://example.com/old</p>";
  const linkedOriginal =
    '<p>Original copy <a href="https://example.com/old" target="_blank" rel="noreferrer">https://example.com/old</a></p>';
  const updated = `<p>Updated copy</p>`;
  const published = {
    capturedOn: "2026-10-05",
    listings: {
      existing: { title, html: updated + notice, previous: { title, html: original + notice, capturedOn: "2026-10-01" } },
      revised: { title, html: original + notice },
      unchanged: { title, html: updated + notice },
    },
  };
  const listings = buildShopListings(
    Object.keys(published.listings).map((handle) => ({ handle, title, description: updated + notice })),
    "2026-10-06T00:00:00Z",
  );

  expect(mergeShopListings(listings, published)).toEqual({
    capturedOn: "2026-10-06",
    listings: {
      existing: { title, html: updated, capturedOn: "2026-10-05", history: [{ title, html: linkedOriginal, capturedOn: "2026-10-01" }] },
      revised: { title, html: updated, history: [{ title, html: linkedOriginal, capturedOn: "2026-10-05" }] },
      unchanged: { title, html: updated, capturedOn: "2026-10-05" },
    },
  });
});

it("applies Simulator notice cleanup to saved history without creating a new version", () => {
  const title = "Simulator Expansion";
  const notice = "<p>THIS IS A DIGITAL EXPANSION. THIS IS NOT A PHYSICAL PRODUCT!</p><p>KD: Simulator is required to play.</p>";
  const current = "<p>Includes two digital miniatures.</p>";
  const earlier = "<p>Includes one digital miniature.</p>";
  const listings = buildShopListings(
    [{ handle: "example", title, description: `<div class="kds-info">${notice}</div>${current}` }],
    "2026-10-06T00:00:00Z",
  );
  const savedNotice = `<div class="simulator-notice">${notice}</div>`;
  const published = {
    capturedOn: "2026-10-05",
    listings: {
      example: {
        title,
        html: savedNotice + current,
        history: [{ title, html: savedNotice + earlier, capturedOn: "2026-10-01" }],
      },
    },
  };

  expect(mergeShopListings(listings, published)).toEqual({
    capturedOn: "2026-10-06",
    listings: {
      example: {
        title,
        html: current,
        capturedOn: "2026-10-05",
        history: [{ title, html: earlier, capturedOn: "2026-10-01" }],
      },
    },
  });
});

it("inserts backfilled copy between newer and older versions without changing the latest description", () => {
  const title = "Example";
  const original = { title, html: "<p>Original</p>", capturedOn: "2026-10-01" };
  const intermediate = { title, html: "<p>Intermediate</p>", capturedOn: "2026-10-02" };
  const latest = { title, html: "<p>Latest</p>", history: [original] };
  const published = { capturedOn: "2026-10-03", listings: { example: latest } };
  const archive = buildShopListings([{ handle: "example", title, description: intermediate.html }], intermediate.capturedOn);

  expect(mergeShopListings(archive, published)).toEqual({
    capturedOn: "2026-10-03",
    listings: { example: { ...latest, history: [intermediate, original] } },
  });
});

it("publishes eligible listings and links their saved IDs on catalog records", async ({ onTestFinished }) => {
  const catalog: Catalog = {
    content: {
      example: {
        name: "Example",
        tags: [],
        editions: [
          { id: "box", label: "Box", handle: "example" },
          { id: "sim", label: "Sim", handle: "kds-example" },
        ],
      },
      active: { name: "Active", tags: [], handle: "preorder-active" },
      empty: { name: "Empty", tags: [], handle: "empty" },
      shared: {
        name: "Shared",
        tags: [],
        handle: "shared",
        editions: [
          { id: "first-run", label: "First Run" },
          { id: "encore", label: "Encore" },
        ],
      },
    },
    accessories: {},
    bundles: {},
    homebrew: {},
    "included-only": {},
  };
  const snapshot = {
    capturedOn: "2026-12-06",
    listings: {
      "kickstarter-clone": { title: "Example Kickstarter", html: "<p>Campaign copy</p>" },
      "kickstarter-empty": { title: "Empty", html: "" },
      "preorder-example": { title: "Example preorder", html: "<p>Preorder copy</p>" },
      "preorder-active": { title: "Active preorder", html: "<p>Still current</p>" },
      "kickstarter-unrelated": { title: "Unrelated", html: "<p>Unrelated</p>" },
      "shared-preorder": { title: "Shared preorder", html: "<p>Shared preorder copy</p>" },
      "empty-preorder": { title: "Unmapped preorder", html: "<p>Unmapped preorder copy</p>" },
    },
  };
  const mappings = {
    "kickstarter-clone": { category: "content", itemId: "example", editionId: "box" },
    "shared-preorder": {
      category: "content",
      itemId: "shared",
      retired: "Historical preorder listing",
      variantEditionIds: { "1": "first-run", "2": "encore" },
    },
  } as const;
  const directory = await mkdtemp(join(tmpdir(), "guidepost-description-plan-"));
  onTestFinished(() => rmdir(directory));
  const planned = await planShopListingPublication(join(directory, "static/kdm/catalog"), catalog, mappings, undefined, {
    snapshot,
    revision: "fixture",
  });
  expect(Object.keys(planned.snapshot!.listings)).toEqual(["kickstarter-clone", "preorder-active", "preorder-example", "shared-preorder"]);
  expect(catalog.content.example?.editions?.map((edition) => edition.shopDescriptionIds)).toEqual([
    ["preorder-example", "kickstarter-clone"],
    undefined,
  ]);
  expect(catalog.content.active?.shopDescriptionIds).toEqual(["preorder-active"]);
  expect(catalog.content.empty).not.toHaveProperty("shopDescriptionIds");
  expect(catalog.content.shared?.shopDescriptionIds).toEqual(["shared-preorder"]);
});

it("keeps saved description IDs on their stable release when its shop handle changes", () => {
  const catalog: Catalog = {
    content: {
      example: {
        name: "Example",
        tags: [],
        handle: "shared",
        editions: [
          { id: "box", label: "Box", handle: "original-listing" },
          { id: "first-run", label: "First Run" },
          { id: "encore", label: "Encore", shopDescriptionIds: [] },
          { id: "component", label: "Plastic", includedOnly: true },
        ],
      },
    },
    accessories: {},
    bundles: {},
    homebrew: {},
    "included-only": {},
  };
  const copy = { title: "Example", html: "<p>Known copy</p>" };
  const snapshot = {
    capturedOn: "2026-12-06",
    listings: { shared: copy, "original-listing": copy, "previous-listing": copy },
  };
  const mappings = {
    "previous-listing": { category: "content", itemId: "example", editionId: "box", retired: "Original archived shop entry." },
  } as const;
  const item = catalog.content.example!;
  const [box, firstRun, encore, component] = item.editions!;
  expect(syncShopDescriptionReferences(catalog, snapshot, mappings)).toBe(true);
  expect(item.shopDescriptionIds).toEqual(["shared"]);
  expect(box?.shopDescriptionIds).toEqual(["original-listing", "previous-listing"]);
  expect(firstRun).not.toHaveProperty("shopDescriptionIds");
  expect(encore?.shopDescriptionIds).toEqual([]);
  expect(component).not.toHaveProperty("shopDescriptionIds");

  box!.handle = "new-listing";
  expect(syncShopDescriptionReferences(catalog, snapshot, mappings)).toBe(false);
  expect(box?.shopDescriptionIds).toEqual(["original-listing", "previous-listing"]);
  const refreshed = { ...snapshot, listings: { ...snapshot.listings, "new-listing": { ...copy, html: "<p>New copy</p>" } } };
  expect(syncShopDescriptionReferences(catalog, refreshed, mappings)).toBe(true);
  expect(box?.shopDescriptionIds).toEqual(["new-listing", "original-listing", "previous-listing"]);
  expect(syncShopDescriptionReferences(catalog, refreshed, mappings)).toBe(false);
});

it.each([
  { target: "item", sim: false },
  { target: "edition", sim: false },
  { target: "edition", sim: true },
])("keeps a preorder selectable with a retail handle on the $target and Sim present = $sim", ({ target, sim }) => {
  const item = {
    name: "Campaigns of Death",
    tags: [],
    handle: "preorder-campaigns-of-death",
    editions: [{ id: "box", label: "Preorder" }],
  } satisfies Catalog["content"][string];
  const catalog: Catalog = { content: { example: item }, accessories: {}, bundles: {}, homebrew: {}, "included-only": {} };
  const record = catalog.content.example!;
  const simulator = { id: "sim", label: "Sim", handle: "kds-campaigns-of-death" };
  if (sim) record.editions!.push(simulator);
  const [box, simEdition] = record.editions!;
  const preorder = { title: "Campaigns of Death preorder", html: "<p>Preorder copy</p>", capturedOn: "2026-12-06" };
  const published = {
    capturedOn: preorder.capturedOn,
    listings: {
      "preorder-campaigns-of-death": preorder,
      "kds-campaigns-of-death": { title: "Sim", html: "<p>Sim copy</p>" },
    },
  };
  const mappings = {
    "preorder-campaigns-of-death": { category: "content", itemId: "example", retired: "Replaced by retail" },
  } as const;
  syncShopDescriptionReferences(catalog, published, mappings);
  expect(record.shopDescriptionIds).toEqual(["preorder-campaigns-of-death"]);
  expect(box!.shopDescriptionIds).toBeUndefined();

  (target === "item" ? record : box!).handle = "campaigns-of-death";
  const released = {
    capturedOn: "2027-01-01",
    listings: { ...published.listings, "campaigns-of-death": { title: "Campaigns of Death", html: "<p>Retail copy</p>" } },
  };
  syncShopDescriptionReferences(catalog, released, mappings);
  expect(box!.shopDescriptionIds ?? record.shopDescriptionIds).toEqual(["campaigns-of-death", "preorder-campaigns-of-death"]);
  if (sim) expect(simEdition!.shopDescriptionIds).toEqual(["kds-campaigns-of-death"]);
  expect(syncShopDescriptionReferences(catalog, released, mappings)).toBe(false);
});
