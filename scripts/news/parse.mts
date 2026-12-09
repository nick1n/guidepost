import { normalizeWhitespace } from "#lib/helpers.ts";
import { Parser } from "htmlparser2";
import { productUrl, shopLinkUrl } from "../catalog/shop.mts";

export const newsUrl = "https://kingdomdeath.com/news";
export type Post = { date: string; title: string; postUrl: string };
export type Link = Post & { itemName: string; shopUrl: string };
type Anchor = { href: string; text: string[]; alt: string[]; line: (string | Anchor)[] };

export function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Expected an object in source data");
  return value as Record<string, unknown>;
}

export function string(value: unknown): string {
  if (typeof value !== "string") throw new Error("Expected a string in source data");
  return value;
}

export function post(value: unknown): Post {
  const data = record(value);
  const result = { date: string(data.date), title: string(data.title), postUrl: string(data.postUrl) };
  if (
    !result.title.trim() ||
    !Number.isFinite(Date.parse(result.date)) ||
    !/^https:\/\/kingdomdeath\.com\/news\/[\w-]+$/.test(result.postUrl)
  ) {
    throw new Error("Invalid post metadata");
  }
  return result;
}

export function pageData(html: string) {
  let active = false;
  let json = "";
  new Parser({
    onopentag(name, attrs) {
      if (name === "script" && attrs.id === "__NEXT_DATA__") active = true;
    },
    onclosetag(name) {
      if (name === "script") active = false;
    },
    ontext(text) {
      if (active) json += text;
    },
  }).end(html);
  if (!json) throw new Error("Missing __NEXT_DATA__; page may be blocked or site structure changed");
  return record(record(record(record(JSON.parse(json)).props).pageProps).data);
}

export function keepUrl(value: string) {
  try {
    productUrl(value);
    return true;
  } catch {
    return false;
  }
}

function usefulLabel(text: string) {
  return (
    text.length > 0 &&
    text.length <= 180 &&
    !/^(?:read more|learn more|shop(?: now)?|buy(?: now)?|click here|here|keys|finally|made to order miniature|view(?: more)?|image|https?:\/\/\S+)[.!]?$/i.test(
      text,
    )
  );
}

function deriveName(anchor: Anchor, url: URL): [string, number] {
  const label = normalizeWhitespace(anchor.text.join(""));
  if (usefulLabel(label)) return [label, 3];
  if (/^(?:read|learn) more[.!]?$/i.test(label) && anchor.line.filter((part) => typeof part !== "string").length === 1) {
    const context = normalizeWhitespace(anchor.line.filter((part) => typeof part === "string").join("")).replace(
      /^[\s\-:|\u2013\u2014]+|[\s\-:|\u2013\u2014]+$/g,
      "",
    );
    if (usefulLabel(context) && context.split(" ").length <= 15 && !/[.!?](?:\s|$)/.test(context)) {
      return [context, 4];
    }
  }
  const alt = normalizeWhitespace(anchor.alt.join(" "));
  if (usefulLabel(alt)) return [alt, 2];
  const slug = url.pathname.replace(/\/$/, "").split("/").at(-1) ?? "";
  let decoded = slug;
  try {
    decoded = decodeURIComponent(slug);
  } catch {
    // Preserve malformed percent escapes from the source URL as readable text.
  }
  return [decoded.replaceAll("-", " ") || "Kingdom Death shop", 1];
}

export function extractLinks(body: string, metadata: Post): Link[] {
  const breaks = new Set(["br", "p", "div", "li", "td", "tr", "h1", "h2", "h3", "h4", "hr"]);
  const anchors: Anchor[] = [];
  let line: (string | Anchor)[] = [];
  let anchor: Anchor | undefined;
  let ignored = 0;
  new Parser({
    onopentag(tag, attrs) {
      if (["script", "style", "head"].includes(tag)) ignored++;
      if (ignored) return;
      if (breaks.has(tag) && line.length) line = [];
      if (tag === "a") {
        anchor = { href: attrs.href ?? "", text: [], alt: [], line };
        anchors.push(anchor);
        line.push(anchor);
      }
      if (tag === "img" && anchor && attrs.alt) anchor.alt.push(attrs.alt);
    },
    onclosetag(tag) {
      if (["script", "style", "head"].includes(tag)) ignored = Math.max(0, ignored - 1);
      if (ignored) return;
      if (tag === "a") anchor = undefined;
      if (breaks.has(tag) && line.length) line = [];
    },
    ontext(text) {
      if (!ignored) (anchor ? anchor.text : line).push(text);
    },
  }).end(body);
  const found = new Map<string, { row: Link; score: number }>();
  for (const anchor of anchors) {
    let url: URL;
    try {
      url = shopLinkUrl(anchor.href.trim(), metadata.postUrl);
    } catch {
      continue;
    }
    if (!keepUrl(url.href)) continue;
    const [itemName, score] = deriveName(anchor, url);
    if (!found.has(url.href) || score > found.get(url.href)!.score) {
      found.set(url.href, { row: { ...metadata, itemName, shopUrl: url.href }, score });
    }
  }
  return [...found.values()].map(({ row }) => row);
}

export function parseIndex(index: Record<string, unknown>): Post[] {
  if (!Array.isArray(index.stories) || !index.stories.length) throw new Error("News index has no stories");
  const posts = index.stories.map((value) => {
    const story = record(value);
    return post({ date: story.date, title: normalizeWhitespace(string(story.title)), postUrl: `${newsUrl}/${string(story.slug)}` });
  });
  if (new Set(posts.map((entry) => entry.postUrl)).size !== posts.length) throw new Error("News index has duplicate slugs");
  return posts;
}

export function articleData(html: string) {
  return record(pageData(html).article);
}

export function parseArticle(html: string, metadata: Post) {
  const article = articleData(html);
  const body = string(article.body);
  if (!body.trim() || article.bottomLink) throw new Error("Missing article body or unsupported bottomLink");
  return extractLinks(body, metadata);
}
