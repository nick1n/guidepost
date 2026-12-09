import { createHash } from "node:crypto";
import { shopLinkUrl } from "../catalog/shop.mts";
import { keepUrl, newsUrl, post, record, string, type Link, type Post } from "./parse.mts";

type Entry = Post & { status: "read" | "unread"; linkCount?: number; error?: string };
export type Report = {
  source: string;
  startedAt: string;
  finishedAt?: string;
  complete: boolean;
  discoveredPosts: number;
  posts: Entry[];
  links: Link[];
  errors: string[];
  requestsThisRun: number;
  skippedPostsThisRun: number;
  processedPostsThisRun: number;
  removedLinksThisRun: number;
  linkHistoryVersion?: number;
  historyRecovery?: { postsRecovered: number; postsMissingCache: number };
};

export function postFingerprints(report: Pick<Report, "posts" | "links">): Record<string, string> {
  const linksByPost = new Map<string, { itemName: string; shopUrl: string }[]>();
  for (const { postUrl, itemName, shopUrl } of report.links) {
    const links = linksByPost.get(postUrl) ?? [];
    links.push({ itemName, shopUrl });
    linksByPost.set(postUrl, links);
  }
  return Object.fromEntries(
    report.posts
      .filter((post) => post.status === "read" && !post.error)
      .map((post) => [
        post.postUrl,
        createHash("sha256")
          .update(JSON.stringify({ date: post.date, title: post.title, links: linksByPost.get(post.postUrl) ?? [] }))
          .digest("hex"),
      ]),
  );
}

export function newReport(): Report {
  return {
    source: newsUrl,
    startedAt: new Date().toISOString(),
    complete: false,
    discoveredPosts: 0,
    posts: [],
    links: [],
    errors: [],
    requestsThisRun: 0,
    skippedPostsThisRun: 0,
    processedPostsThisRun: 0,
    removedLinksThisRun: 0,
  };
}

export function parseReport(text: string): Report {
  const data = record(JSON.parse(text));
  if (data.source !== newsUrl || !Array.isArray(data.posts) || !Array.isArray(data.links)) throw new Error("Invalid existing export");
  const report = newReport();
  if (typeof data.linkHistoryVersion === "number") report.linkHistoryVersion = data.linkHistoryVersion;
  if (data.historyRecovery) report.historyRecovery = data.historyRecovery as Report["historyRecovery"];
  report.posts = data.posts.map((value) => {
    const entry = record(value);
    if (entry.status !== "read" && entry.status !== "unread") throw new Error("Invalid post status in export");
    return { ...post(entry), status: entry.status, ...(typeof entry.error === "string" ? { error: entry.error } : {}) };
  });
  if (new Set(report.posts.map((entry) => entry.postUrl)).size !== report.posts.length) throw new Error("Duplicate posts in export");
  report.links = data.links.map((value) => {
    const link = record(value);
    const metadata = post(link);
    if (!report.posts.some((entry) => entry.postUrl === metadata.postUrl && entry.status === "read")) {
      throw new Error("Export contains a link without a successfully processed post");
    }
    return { ...metadata, itemName: string(link.itemName), shopUrl: string(link.shopUrl) };
  });
  normalizeReport(report);
  return report;
}

export function normalizeReport(report: Report, publicationDates = new Map<string, string>()) {
  const previousCount = report.links.length;
  const seen = new Set<string>();
  // Compare source timestamps before shortening dates, regardless of discovery order.
  const timestamp = (link: Link) => Date.parse(publicationDates.get(link.postUrl) ?? link.date);
  report.links = report.links
    .filter((link) => keepUrl(link.shopUrl))
    .map((link) => ({ ...link, shopUrl: shopLinkUrl(link.shopUrl).href }))
    .sort((a, b) => timestamp(a) - timestamp(b) || a.postUrl.localeCompare(b.postUrl))
    .filter((link) => {
      const key = JSON.stringify([link.postUrl, link.shopUrl, link.itemName]);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .map(({ date, title, postUrl, itemName, shopUrl }) => ({ date: date.slice(0, 10), title, postUrl, itemName, shopUrl }));
  report.removedLinksThisRun += previousCount - report.links.length;
  for (const entry of report.posts) {
    entry.date = entry.date.slice(0, 10);
    if (entry.status === "read") entry.linkCount = report.links.filter((link) => link.postUrl === entry.postUrl).length;
  }
}

export type ArticleResult = { links: Link[] } | { error: string };

export function applyArticleResult(report: Report, metadata: Post, result: ArticleResult, publicationDates: Map<string, string>): Report {
  const position = report.posts.findIndex((entry) => entry.postUrl === metadata.postUrl);
  const previous = report.posts[position];
  const posts = report.posts.map((entry) => ({ ...entry }));
  const next = { ...report, processedPostsThisRun: report.processedPostsThisRun + 1, posts };
  let entry: Entry;
  if ("links" in result) {
    next.links = [...report.links.filter((link) => link.postUrl !== metadata.postUrl), ...result.links];
    entry = { ...metadata, status: "read", linkCount: result.links.length };
  } else if (previous?.status === "read") {
    entry = { ...previous, error: result.error };
  } else {
    entry = { ...metadata, status: "unread", error: result.error };
  }
  if (position === -1) posts.push(entry);
  else posts[position] = entry;
  normalizeReport(next, publicationDates);
  return next;
}

export function csv(report: Report) {
  const quote = (text: string) => `"${(/^[\s]*[=+@-]/.test(text) ? "'" + text : text).replaceAll('"', '""')}"`;
  const rows = [
    ["Post date", "Post title", "Post URL", "Item name", "Shop URL"],
    ...report.links.map((link) => [link.date, link.title, link.postUrl, link.itemName, link.shopUrl]),
  ];
  return "\uFEFF" + rows.map((row) => row.map(quote).join(",")).join("\r\n") + "\r\n";
}
