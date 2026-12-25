import { pluralize } from "#lib/helpers.ts";
import type { Difference, Listing } from "./details.mts";
import type { Review, ShopDescriptionChange } from "./schema.mts";

export type ReviewProposal = { item: string; proposal: string; evidence: string };
type Change = Review["changes"][number];

const labels: Record<string, string> = {
  available: "Purchase availability",
  shop: "Shop status",
  prices: "Price history",
  url: "URL",
};
const shopStates: Record<string, string> = { "in-stock": "In stock", "out-of-stock": "Out of stock", missing: "Stock unconfirmed" };
const dateFormatter = new Intl.DateTimeFormat("en-US", { dateStyle: "long", timeZone: "UTC" });

function escapeHtml(text: string) {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}

function link(url: string, label: string) {
  const parsed = URL.parse(url);
  const text = escapeHtml(label);
  if (parsed?.protocol !== "https:" || parsed.username || parsed.password) return text;
  return `<a href="${escapeHtml(parsed.href)}" target="_blank" rel="noreferrer">${text}</a>`;
}

function label(field: string) {
  const words = field.replaceAll(/([a-z])([A-Z])/g, "$1 $2");
  return labels[field] ?? words.charAt(0).toUpperCase() + words.slice(1);
}

function orderOnly(difference: Difference) {
  if (difference.field === "editions.order") return true;
  if (!["tags", "aliases", "announcements"].includes(difference.field)) return false;
  const { before, after } = difference;
  return Array.isArray(before) && Array.isArray(after) && before.length === after.length && before.every((value) => after.includes(value));
}

function stockOnly(difference: Difference) {
  if (/^editions\[[^\]]+\]\.(?:shop|available)$/.test(difference.field) || difference.field === "shop") return true;
  const tags = [...(difference.added ?? []), ...(difference.removed ?? [])];
  return difference.field === "tags" && tags.length > 0 && tags.every((tag) => tag === "in-stock");
}

function valueText(value: unknown, field: string, currency: string) {
  if (field === "available") return value === true ? "Available" : "Unavailable";
  if (value === undefined) {
    if (field === "shop") return "Unknown";
    return "None";
  }
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (field === "shop" && typeof value === "string") return escapeHtml(shopStates[value] ?? value);
  if (["price", "prices"].includes(field)) {
    const amounts: unknown[] = Array.isArray(value) ? value : [value];
    if (amounts.every((amount) => typeof amount === "number")) {
      const format = new Intl.NumberFormat("en-US", { style: "currency", currency });
      return escapeHtml(amounts.map((amount) => format.format(amount / 100)).join(", "));
    }
  }
  if (typeof value === "string") return escapeHtml(value);
  if (Array.isArray(value) && value.every((entry) => typeof entry === "string")) return escapeHtml(value.join(", "));
  return `<pre>${escapeHtml(JSON.stringify(value, null, 2))}</pre>`;
}

function renderDifference(difference: Difference, change: Change) {
  const editionField = difference.field.match(/^editions\[([^\]]+)\](?:\.(.+))?$/);
  const field = editionField ? (editionField[2] ?? "edition") : difference.field;
  const heading = label(field);
  const edition = editionField && (change.after.editions?.find((entry) => entry.id === editionField[1])?.label ?? editionField[1]);
  const currency = change.after.currency === "EUR" ? "EUR" : "USD";
  const details =
    difference.added?.length || difference.removed?.length
      ? [
          difference.added?.length ? `<p><strong>Added</strong> ${escapeHtml(difference.added.join(", "))}</p>` : "",
          difference.removed?.length ? `<p><strong>Removed</strong> ${escapeHtml(difference.removed.join(", "))}</p>` : "",
        ].join("")
      : `<dl class="values"><div><dt>Before</dt><dd>${valueText(difference.before, field, currency)}</dd></div><div><dt>Proposed</dt><dd>${valueText(difference.after, field, currency)}</dd></div></dl>`;
  return `<li><h4>${escapeHtml(heading)}${edition ? `<span>${escapeHtml(edition)}</span>` : ""}</h4>${details}</li>`;
}

function renderListing(listing: Listing) {
  const title = typeof listing.product.title === "string" ? listing.product.title : listing.url;
  return `<li>${link(listing.url, title)}</li>`;
}

function renderDescriptionChange({ handle, copy, history, links }: ShopDescriptionChange) {
  function renderCopy(value: NonNullable<typeof copy>["before"]) {
    if (!value) return "None";
    return `<strong>${escapeHtml(value.title)}</strong><p class="copy">${escapeHtml(value.text)}</p>`;
  }

  let description = "";
  if (copy) {
    const noun = copy.version === "history" ? "Description history" : "Description";
    let action = "changed";
    if (!copy.before) action = "added";
    else if (!copy.after) action = "removed";
    description = `<h4>${noun} ${action}</h4><dl class="values"><div><dt>Before</dt><dd>${renderCopy(copy.before)}</dd></div><div><dt>Proposed</dt><dd>${renderCopy(copy.after)}</dd></div></dl>`;
  }
  const historyEntries = (["added", "removed"] as const).flatMap((action) =>
    (history?.[action] ?? []).map((version) => {
      const capturedOn = escapeHtml(version.capturedOn);
      return `<li><p>${label(action)} <time datetime="${capturedOn}">${capturedOn}</time></p>${renderCopy(version)}</li>`;
    }),
  );
  const historyDetails = historyEntries.length ? `<h4>Description history</h4><ul class="differences">${historyEntries.join("")}</ul>` : "";
  const descriptionLinks = links
    ? `<h4>Description links changed</h4><dl class="values"><div><dt>Before</dt><dd>${escapeHtml(links.before.join(", ") || "None")}</dd></div><div><dt>Proposed</dt><dd>${escapeHtml(links.after.join(", ") || "None")}</dd></div></dl>`
    : "";
  return `<article class="change"><h3>${escapeHtml(handle)}</h3>${description}${historyDetails}${descriptionLinks}</article>`;
}

function renderChange(change: Change) {
  const byField = new Map(change.differences.map((difference) => [difference.field, difference]));
  const differences = change.differences.filter((difference) => {
    const { field } = difference;
    if (field === "item" || orderOnly(difference)) return false;
    if (field.endsWith(".available")) {
      const stock = byField.get(field.replace(/\.available$/, ".shop"));
      return !stock || stock.after === "missing";
    }
    if (field.endsWith(".shop") && difference.after === "missing") {
      return !byField.has(field.replace(/\.shop$/, ".available"));
    }
    return true;
  });
  const listing = change.listings?.length
    ? `<ul class="evidence" aria-label="Shop evidence">${change.listings.map(renderListing).join("")}</ul>`
    : "";
  const isNew = change.differences.some((difference) => difference.field === "item");
  return `<article class="change"><h3>${escapeHtml(change.after.name)}</h3>
    ${isNew ? `<p>New item <code>${escapeHtml(`${change.category}/${change.itemId}`)}</code></p><p>${escapeHtml(change.after.tags.join(", "))}</p>` : ""}
    ${differences.length ? `<ul class="differences">${differences.map((difference) => renderDifference(difference, change)).join("")}</ul>` : ""}${listing}</article>`;
}

export function renderReviewHtml(review: Review, proposals: readonly ReviewProposal[] = []) {
  const ordering = review.changes.filter((change) => change.differences.length && change.differences.every(orderOnly));
  const stock = review.changes.filter(
    (change) => change.differences.some(stockOnly) && change.differences.every((d) => stockOnly(d) || orderOnly(d)),
  );
  const other = review.changes.filter((change) => !ordering.includes(change) && !stock.includes(change));
  const descriptions = review.monthly?.shopDescriptions?.changes ?? [];
  const warnings = [...new Set(review.warnings)];
  const date = dateFormatter.format(new Date(review.monthly?.checkedAt ?? review.preparedAt));
  const routine = [
    stock.length ? `${pluralize(stock.length, "item")} with stock or availability changes only` : "",
    ordering.length ? `${pluralize(ordering.length, "item")} with ordering changes only` : "",
  ].filter(Boolean);
  const issues = Map.groupBy(review.unresolved, (issue) => issue.handle);
  const suggestions = Map.groupBy(proposals, (proposal) => proposal.item);

  function renderDecision(handle: string) {
    const findings = issues.get(handle) ?? [];
    const reasons = findings
      .map(
        ({ reason, candidates }) =>
          `<p><strong>Issue</strong> ${escapeHtml(reason)}</p>${candidates?.length ? `<p>Possible matches <strong>${escapeHtml(candidates.join(", "))}</strong></p>` : ""}`,
      )
      .join("");
    const solutions = (suggestions.get(handle) ?? [])
      .map(
        ({ proposal, evidence }) => `<p><strong>Proposal</strong> ${escapeHtml(proposal)}</p><p class="copy">${escapeHtml(evidence)}</p>`,
      )
      .join("");
    const listings = findings.map(({ listing }) => (listing ? renderListing(listing) : "")).join("");
    return `<article class="proposal"><h3>${escapeHtml(handle)}</h3>${reasons}${solutions}${listings ? `<ul class="evidence">${listings}</ul>` : ""}</article>`;
  }

  const proposalsHtml = [...suggestions.keys()].map(renderDecision).join("");
  const unresolved = [...issues.keys()]
    .filter((handle) => !suggestions.has(handle))
    .map(renderDecision)
    .join("");

  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Kingdom Death catalog review</title><style>${styles}</style></head>
<body><main>
  <header><p class="date">${review.monthly ? "Shop snapshot" : "Tag review"} from ${date}</p><h1>Kingdom Death catalog review</h1></header>
  ${warnings.length ? `<section aria-labelledby="warnings"><h2 id="warnings">Review warnings</h2><ul>${warnings.map((warning) => `<li>${escapeHtml(warning)}</li>`).join("")}</ul></section>` : ""}
  ${proposals.length ? `<section aria-labelledby="proposals"><h2 id="proposals">Proposed resolutions</h2>${proposalsHtml}</section>` : ""}
  ${unresolved ? `<section aria-labelledby="unresolved"><h2 id="unresolved">Unresolved listings</h2>${unresolved}</section>` : ""}
  ${descriptions.length ? `<section aria-labelledby="descriptions"><h2 id="descriptions">Shop description changes</h2>${descriptions.map(renderDescriptionChange).join("")}</section>` : ""}
  ${other.length ? `<section aria-labelledby="changes"><h2 id="changes">Other changes for approval</h2>${other.map(renderChange).join("")}</section>` : ""}
  ${!other.length && !descriptions.length && !proposals.length && !review.unresolved.length && !warnings.length ? "<section><p>No individual decisions need review.</p></section>" : ""}
  ${routine.length ? `<footer><p>The full review includes ${routine.join(" and ")}.</p></footer>` : ""}
</main></body></html>`;
}

const styles = `
:root { color-scheme: light dark; }
* { box-sizing: border-box; }
body { margin: 0; color: var(--foreground, CanvasText); font: 1rem/1.55 var(--font-sans, system-ui, sans-serif); }
main { max-inline-size: 54rem; margin-inline: auto; }
header, section, footer { margin-block: 1.15rem; }
h1, h2, h3, h4, p, dl, dd { margin: 0; }
h1 { font-size: clamp(1.6rem, 4vw, 2.35rem); line-height: 1.15; letter-spacing: -.025em; margin-block: .25rem .65rem; }
h2 { font-size: 1.2rem; margin-block-end: .65rem; }
h3, h4 { font-size: 1rem; }
header > p, footer { color: var(--muted-foreground, color-mix(in srgb, CanvasText 70%, Canvas)); }
.date { font-size: .875rem; }
.change, .proposal { border: 1px solid var(--border, color-mix(in srgb, CanvasText 20%, Canvas)); border-radius: var(--radius, .6rem); background: var(--card, Canvas); margin-block: .55rem; padding: .75rem 1rem; }
.proposal p { margin-block-start: .3rem; }
h4 span { margin-inline-start: .5rem; font-size: .8rem; font-weight: 400; }
.differences, .evidence { list-style: none; padding: 0; margin: .55rem 0; }
.differences > li + li, .evidence > li + li { margin-block-start: .5rem; }
.differences h4 span { color: var(--muted-foreground, currentColor); }
.values { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .4rem; margin-block-start: .2rem; }
.values > div { border-radius: var(--radius, .5rem); padding: .35rem .65rem; background: var(--secondary, color-mix(in srgb, CanvasText 6%, Canvas)); overflow-wrap: anywhere; }
.values dt { font-size: .75rem; font-weight: 650; }
.copy { white-space: pre-wrap; overflow-wrap: anywhere; color: var(--muted-foreground, currentColor); }
pre { margin: .25rem 0; font: .8rem/1.5 var(--font-mono, monospace); white-space: pre-wrap; overflow-wrap: anywhere; }
a { color: var(--primary, LinkText); overflow-wrap: anywhere; text-underline-offset: .15em; }
:focus-visible { outline: 2px solid var(--ring, Highlight); outline-offset: 2px; }
footer { font-size: .875rem; }
`;
