import { parseDocument } from "htmlparser2";
import { expect, it } from "vitest";
import { renderReviewHtml } from "#scripts/catalog/review/html.mts";
import type { Review } from "#scripts/catalog/review/schema.mts";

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
