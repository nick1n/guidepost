import { parseDocument } from "htmlparser2";
import { expect, it } from "vitest";
import { renderReviewHtml } from "#scripts/catalog/review/html.mts";
import { parseReview, type Review } from "#scripts/catalog/review/schema.mts";

it("shows decisions and exceptional changes while summarizing routine records", () => {
  const hash = "a".repeat(64);
  const review: Review = {
    date: "tags-only",
    preparedAt: "2026-12-06T00:00:00Z",
    baselineHash: hash,
    schemaHash: hash,
    tagsHash: hash,
    tagSchemaHash: hash,
    mappingsHash: hash,
    excluded: 0,
    warnings: [],
    validation: { items: 3, editions: 3, importRows: 0, schemas: "passed", references: "passed", cycles: "none" },
    unresolved: [],
    changes: [
      {
        category: "content",
        itemId: "sale",
        after: { name: "Sale & restock", tags: ["in-stock"], editions: [{ id: "box", label: "Box" }] },
        differences: [
          { field: "editions[box].prices", change: "changed", before: [1950], after: [1950, 3400] },
          { field: "editions[box].available", change: "removed", before: true },
          { field: "editions[box].shop", change: "changed", before: "in-stock", after: "missing" },
        ],
        listings: [
          {
            checkedAt: "2026-12-06T00:00:00Z",
            url: "javascript:alert(1)",
            product: { title: "<script>cached</script>", description: "Full source description" },
          },
        ],
      },
      {
        category: "content",
        itemId: "restock",
        after: { name: "Restock only", tags: ["in-stock"] },
        differences: [{ field: "tags", change: "changed", added: ["in-stock"] }],
      },
      {
        category: "accessories",
        itemId: "reordered",
        after: { name: "Same tags", tags: ["coin", "red"] },
        differences: [{ field: "tags", change: "changed", before: ["red", "coin"], after: ["coin", "red"] }],
      },
    ],
  };
  const html = renderReviewHtml(review, [{ item: "<img src=x onerror=alert(1)>", proposal: "Add tag", evidence: "Source & review" }]);
  const parsed = parseDocument(html);
  expect(parsed.children.some((node) => node.type === "tag" && node.name === "html")).toBe(true);
  expect(html).toContain("$19.50, $34.00");
  expect(html).toMatch(/Purchase availability[\s\S]*<dd>Available<\/dd>[\s\S]*<dd>Unavailable<\/dd>/);
  expect(html).not.toContain("Stock unconfirmed");
  expect(html).toContain("1 item with stock or availability changes only and 1 item with ordering changes only");
  expect(html).not.toContain("Restock only");
  expect(html).not.toContain("Same tags");
  expect(html).not.toContain("Full source description");
  expect(html).toContain("Sale &amp; restock");
  expect(html).toContain("&lt;script&gt;cached&lt;/script&gt;");
  expect(html).toContain("Source &amp; review");
  expect(html).not.toContain("<script>");
  expect(html).not.toContain("<img");
  expect(html).not.toContain('href="javascript:');
});

it("groups exact listing proposals with their evidence and leaves other issues unresolved", () => {
  const hash = "a".repeat(64);
  const matchedIssue = {
    handle: "example",
    reason: "Listing could match multiple releases",
    candidates: ["content/example/first", "content/example/encore"],
    listing: {
      checkedAt: "2026-12-06T00:00:00Z",
      url: "https://shop.example.com/products/example",
      product: { title: "Example shop listing" },
    },
  };
  const review: Review = {
    date: "tags-only",
    preparedAt: "2026-12-06T00:00:00Z",
    baselineHash: hash,
    schemaHash: hash,
    tagsHash: hash,
    tagSchemaHash: hash,
    mappingsHash: hash,
    excluded: 0,
    warnings: [],
    validation: { items: 0, editions: 0, importRows: 0, schemas: "passed", references: "passed", cycles: "none" },
    unresolved: [matchedIssue, { handle: "new-release", reason: "No matching release found" }],
    changes: [],
  };
  const proposals = [
    { item: "example", proposal: "Map to the Encore release", evidence: "Packaging identifies the release" },
    { item: "New-release", proposal: "Review the title", evidence: "Source uses alternate wording" },
  ];

  const html = renderReviewHtml(review, proposals);
  const resolutions = html.match(/<h2[^>]*>Proposed resolutions<\/h2>([\s\S]*?)<\/section>/)?.[1];
  const unresolved = html.match(/<h2[^>]*>Unresolved listings<\/h2>([\s\S]*?)<\/section>/)?.[1];
  const cards = resolutions?.match(/<article\b[\s\S]*?<\/article>/g);
  expect(cards).toHaveLength(2);
  const matchedCard = cards?.find((card) => card.includes("Map to the Encore release"));
  expect(matchedCard).toContain("Packaging identifies the release");
  expect(matchedCard).toContain(matchedIssue.reason);
  expect(matchedCard).toContain("content/example/first");
  expect(matchedCard).toContain("content/example/encore");
  expect(matchedCard).toContain(`href="${matchedIssue.listing.url}"`);
  expect(matchedCard).toContain(matchedIssue.listing.product.title);
  expect(resolutions).toContain("Review the title");
  expect(resolutions).not.toContain("No matching release found");
  expect(unresolved).toContain("new-release");
  expect(unresolved).toContain("No matching release found");
  expect(unresolved).not.toContain(matchedIssue.reason);

  const fullyProposed = renderReviewHtml({ ...review, unresolved: [matchedIssue] }, proposals);
  expect(fullyProposed).not.toContain("Unresolved listings");
  expect(fullyProposed).toContain("Proposed resolutions");
});

it("renders every dated history change, latest copy, and description links using escaped text", () => {
  const hash = "a".repeat(64);
  const review: Review = {
    date: "monthly",
    preparedAt: "2026-12-06T00:00:00Z",
    baselineHash: hash,
    schemaHash: hash,
    tagsHash: hash,
    tagSchemaHash: hash,
    mappingsHash: hash,
    excluded: 0,
    warnings: [],
    validation: { items: 0, editions: 0, importRows: 0, schemas: "passed", references: "passed", cycles: "none" },
    unresolved: [],
    changes: [],
    newsHash: hash,
    monthly: {
      posts: {},
      importsHash: null,
      availability: { checked: 0, available: 0, changed: 0, shopChanged: 0, tagsChanged: 0, unmatched: 0 },
      checkedAt: "2026-12-06T00:00:00Z",
      shopDescriptions: {
        baselineHash: hash,
        changes: [
          {
            handle: "example",
            copy: { version: "latest", before: { title: "Example", text: "Prior copy" }, after: { title: "Example", text: "New copy" } },
            history: {
              added: [
                { title: "Same day", text: "Text with <img src=x>", capturedOn: "2026-12-01" },
                { title: "Recovery & revision", text: "Earlier\ncopy", capturedOn: "2026-12-01" },
              ],
              removed: [{ title: "Discarded <version>", text: "Former copy", capturedOn: "2026-11-01" }],
            },
            links: { before: ["content/example/first"], after: ["content/example/encore"] },
          },
          { handle: "legacy", copy: { version: "history", after: { title: "Legacy review", text: "Undated history" } } },
        ],
      },
    },
  };
  const html = renderReviewHtml(parseReview(JSON.stringify(review)));
  expect(html).toMatch(/Description changed[\s\S]*<dt>Before<\/dt>[\s\S]*Prior copy[\s\S]*<dt>Proposed<\/dt>[\s\S]*New copy/);
  expect(html.match(/Added <time datetime="2026-12-01">2026-12-01<\/time>/g)).toHaveLength(2);
  expect(html).toContain('Removed <time datetime="2026-11-01">2026-11-01</time>');
  expect(html).toContain("Text with &lt;img src=x&gt;");
  expect(html).toContain("Recovery &amp; revision");
  expect(html).toContain("Earlier\ncopy");
  expect(html).toContain("Discarded &lt;version&gt;");
  expect(html).not.toContain("<img");
  expect(html).toMatch(/Description links changed[\s\S]*content\/example\/first[\s\S]*content\/example\/encore/);
  expect(html).toMatch(/Description history added[\s\S]*Legacy review[\s\S]*Undated history/);
});
