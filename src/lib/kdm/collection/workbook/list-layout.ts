import type { Sheet } from "read-excel-file/universal";

type Cells = Sheet["data"][number];

function token(value: unknown) {
  return String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/gu, "");
}

const ownership = ["own", "owned", "have", "purchased"];
const wishes = ["wish", "wished", "wishlist", "wantlist", "want", "wanted", "need", "meh"];

function intent(value: string) {
  if (ownership.includes(value)) return "owned";
  if (wishes.includes(value)) return "wanted";
}

function flag(cell: unknown) {
  const value = String(cell ?? "")
    .trim()
    .toLowerCase();
  if (["", "no", "n", "false", "0", "☐"].includes(value)) return false;
  if (["yes", "y", "true", "1", "x", "✓", "✔", "☑", "✅"].includes(value)) return true;
}

export function listLayout(tab: Sheet) {
  const fallback = intent(token(tab.sheet));
  for (const [index, row] of tab.data.slice(0, 20).entries()) {
    const headings = row.map(token);
    const column = (...names: string[]) => headings.findIndex((heading) => names.includes(heading));
    const explicitName = column("name", "productname", "itemname", "modelname");
    const name = explicitName >= 0 ? explicitName : column("product", "item", "model", "title");
    if (name < 0) continue;
    const owned = column(...ownership, "incollection");
    const wanted = column("wish", "wished", "wishlist", "want", "wanted", "wantlist");
    const status = column("status", "collectionstatus", "ownership");
    const priority = column("priority");
    if (!fallback && owned < 0 && wanted < 0 && status < 0) continue;
    return { start: index + 1, name, owned, wanted, status, priority, edition: column("edition", "release", "version"), fallback };
  }

  // A clearly named tab can also be a plain list, optionally prefixed by a priority.
  if (!fallback) return;
  const first = tab.data.find((row) => row.some((cell) => token(cell)));
  const name = first && intent(token(first[0])) && first[1] ? 1 : 0;
  return { start: 0, name, owned: -1, wanted: -1, status: -1, priority: -1, edition: -1, fallback };
}

export function listIntent(layout: NonNullable<ReturnType<typeof listLayout>>, cells: Cells) {
  const status = token(cells[layout.status]);
  const explicit = intent(status);
  if (status && !explicit) return { warning: "Unknown collection status." };
  const owned = flag(cells[layout.owned]);
  const wanted = flag(cells[layout.wanted]);
  if (owned === undefined || wanted === undefined) return { warning: "Unknown ownership or wishlist checkbox." };
  if (owned || explicit === "owned") return { owned: true };
  if (wanted || explicit === "wanted") return { owned: false };
  // Blank or unchecked fields in a mixed list never clear existing collection data.
  if (layout.owned >= 0 || layout.wanted >= 0 || layout.status >= 0) return;
  const priority = token(cells[layout.priority]);
  if (layout.fallback === "wanted" && priority && !wishes.includes(priority)) return { warning: "Unknown wishlist priority." };
  return { owned: layout.fallback === "owned" };
}
