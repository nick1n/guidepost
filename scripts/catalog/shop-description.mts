import { DomUtils, parseDocument } from "htmlparser2";

const containers = new Set(["p", "div", "ul", "ol", "li", "strong", "em", "h3", "blockquote"]);
const blocks = new Set(["p", "div", "ul", "ol", "li", "h3", "blockquote"]);
const breaks = new Set(["br", "hr"]);
const omitted = new Set(["script", "style", "noscript", "template", "svg", "math", "iframe", "object", "embed", "img"]);
const shopOrigin = "https://shop.kingdomdeath.com";
const plainUrl = /(?<![\p{L}\p{N}_@./])(?:https?:\/\/|www\.)[^\s<>"'“”‘’…—]+/giu;
const openingBrackets = new Map([
  [")", "("],
  ["]", "["],
  ["}", "{"],
]);

type DescriptionNodes = ReturnType<typeof parseDocument>["children"];

const taxHeading = /\bVAT\s*(?:&|and)\s*international\s+tax(?:es)?\b:?/gi;
const taxPolicy =
  /\bPrice\s+does\s+not\s+include\s+VAT\b[^.!?]*[.!?](?:\s*(?:For\s+international\s+customers,\s*please\s+note\s+that\s+we\s+are\s+not\s+responsible\s+for\s+any\s+import\s+duties\b|Any\s+such\s+fees\s+incurred\s+to\s+receive\s+your\s+package\b|Please\s+consult\s+your\s+country[’']s\s+customs\s+policy\b)[^.!?]*[.!?])*/gi;
const simulatorFormat =
  /\bThis\s+is\s+(?:a\s+digital\s+(?:expansion|product(?:\s+bundle)?)|not\s+a\s+physical\s+(?:product|item))\s*[.!]/gi;
const simulatorPurchase = [
  "KD: Simulator is required to play.",
  "You must log in to your Simulator account to purchase this product.",
  "Once your order is complete, your simulator products will be delivered to your Dwelling.",
  "KDS access is required to play.",
  "When you checkout with this, you will be required to log into your KDS account.",
  "After its purchase it will be delivered to your Dwelling in-game.",
].map((sentence) => new RegExp("\\b" + sentence.split(" ").map(RegExp.escape).join("\\s+"), "gi"));
const boilerplate = [taxHeading, taxPolicy, simulatorFormat, ...simulatorPurchase];

function escapeHtml(value: string) {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}

function shopHref(value: string | undefined, handle: string) {
  if (!value?.trim()) return;
  // Some shop links were pasted as breadcrumbs in the source editor.
  const breadcrumb = value.match(/^(?:%20)*https:\/\/shop\.kingdomdeath\.com%20%E2%80%BA%20products%20%E2%80%BA%20([a-z0-9-]+)$/i);
  const url = URL.parse(breadcrumb ? `/products/${breadcrumb[1]}` : value, `${shopOrigin}/products/${handle}`);
  if (!url || url.username || url.password) return;
  if (url.protocol === "http:" && url.hostname === "shop.kingdomdeath.com") url.protocol = "https:";
  if (url.protocol === "https:") return escapeHtml(url.href);
}

function anchor(href: string, content: string) {
  return `<a href="${href}" target="_blank" rel="noreferrer">${content}</a>`;
}

function trimUrl(candidate: string) {
  let url = candidate;
  while (url) {
    const last = url.slice(-1);
    const open = openingBrackets.get(last);
    const endsSentence = /[.,!?;:]/.test(last);
    const unmatchedBracket = open && url.split(last).length > url.split(open).length;
    if (!endsSentence && !unmatchedBracket) break;
    url = url.slice(0, -1);
  }
  return url;
}

function linkText(text: string, handle: string) {
  let end = 0;
  let html = "";
  for (const match of text.matchAll(plainUrl)) {
    const label = trimUrl(match[0]);
    const href = shopHref(/^www\./i.test(label) ? `https://${label}` : label, handle);
    if (!href) continue;
    html += escapeHtml(text.slice(end, match.index)) + anchor(href, escapeHtml(label));
    end = match.index + label.length;
  }
  if (end) return html + escapeHtml(text.slice(end));
}

/** Link text nodes in sanitized HTML while preserving existing anchors and surrounding markup. */
export function linkShopDescriptionUrls(html: string, handle: string) {
  if (!/(?:https?:\/\/|www\.)/i.test(html)) return html;
  const document = parseDocument(html, { withStartIndices: true, withEndIndices: true });
  let end = 0;
  let linked = "";

  function visit(nodes: DescriptionNodes) {
    for (const node of nodes) {
      if (node.type === "text" && node.startIndex !== null && node.endIndex !== null) {
        const content = linkText(node.data, handle);
        if (content === undefined) continue;
        // The parser gives an inclusive end offset into the original HTML.
        linked += html.slice(end, node.startIndex) + content;
        end = node.endIndex + 1;
      } else if ("attribs" in node && node.name !== "a" && !omitted.has(node.name)) {
        visit(node.children);
      }
    }
  }

  visit(document.children);
  return linked + html.slice(end);
}

function render(nodes: DescriptionNodes, handle: string): string {
  return nodes
    .map((node) => {
      if (node.type === "text") return escapeHtml(node.data.replace(/[\t\n\r ]+/g, " "));
      if (!("attribs" in node) || omitted.has(node.name)) return "";

      const name = node.name
        .replace(/^h[1-6]$/, "h3")
        .replace(/^b$/, "strong")
        .replace(/^i$/, "em");
      if (breaks.has(name)) return `<${name}>`;

      const content = render(node.children, handle);
      if (name === "a") {
        const href = shopHref(node.attribs.href, handle);
        return href && content.trim() ? anchor(href, content) : content;
      }
      if (!containers.has(name)) return content;
      if (!content.replaceAll("<br>", "").trim()) return "";

      const callout = name === "div" && /(?:^|\s)(?:kds-info|simulator-notice)(?:\s|$)/.test(node.attribs.class ?? "");
      return `<${name}${callout ? ' class="simulator-notice"' : ""}>${content}</${name}>`;
    })
    .join("");
}

/** Strip repeated purchase and tax notices from rendered descriptions, including previously published copy. */
export function withoutShopBoilerplate(html: string, handle: string): string {
  const document = parseDocument(html);
  const segments: { node: DescriptionNodes[number]; start: number; end: number }[] = [];
  let text = "";

  // The notice can span formatting tags, line breaks, and even separate blocks.
  function collect(nodes: DescriptionNodes) {
    for (const node of nodes) {
      if (node.type === "text" || ("name" in node && node.name === "br")) {
        const start = text.length;
        text += node.type === "text" ? node.data : "\n";
        segments.push({ node, start, end: text.length });
      } else if ("attribs" in node) {
        const block = blocks.has(node.name) || node.name === "hr";
        if (block) text += "\n";
        collect(node.children);
        if (block) text += "\n";
      }
    }
  }

  collect(document.children);
  const matches = boilerplate.flatMap((pattern) => [...text.matchAll(pattern)]);
  if (matches.length === 0) return html;

  const ranges = matches
    .map(({ 0: match, index }) => {
      const end = index + match.length;
      return {
        start: text.slice(0, index).trimEnd().length,
        end: text.slice(end).trim() ? end : text.length,
      };
    })
    .sort((left, right) => right.start - left.start);

  for (const { node, start, end } of segments) {
    for (const range of ranges) {
      if (range.start >= end || range.end <= start) continue;
      if (node.type === "text") {
        node.data = node.data.slice(0, Math.max(0, range.start - start)) + node.data.slice(range.end - start);
      } else {
        DomUtils.removeElement(node);
        break;
      }
    }
  }
  return render(document.children, handle).trim();
}

/** Serialize only the listing elements and attributes Guidepost displays. */
export function shopDescription(html: string, handle: string): string {
  return render(parseDocument(html).children, handle).trim();
}
