import { errorMessage } from "#lib/helpers.ts";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Command, Flag } from "effect/cli";
import { offline, fetch, offlineMode, optionalString, runCommand, workflow } from "../catalog/cli.mts";
import { ShopRequestError } from "../catalog/shop.mts";
import { readCheckpoint, withOutputLock } from "./checkpoint.mts";
import { Downloader, HttpError, readCachedPage } from "./download.mts";
import { articleData, extractLinks, newsUrl, pageData, parseArticle, parseIndex } from "./parse.mts";
import { applyArticleResult, normalizeReport, type ArticleResult, type Report } from "./report.mts";

export { loadReport, saveReport } from "./checkpoint.mts";
export { Downloader, downloadNewsPage, NewsRequestError } from "./download.mts";
export { extractLinks, keepUrl, pageData } from "./parse.mts";
export { csv, newReport, normalizeReport, postFingerprints, type Report } from "./report.mts";

export async function recoverCachedHistory(report: Report, cache: string) {
  if (report.linkHistoryVersion === 3) return;
  let postsRecovered = 0;
  let postsMissingCache = 0;
  for (const metadata of report.posts.filter((entry) => entry.status === "read")) {
    const html = await readCachedPage(cache, metadata.postUrl);
    if (html === undefined) {
      postsMissingCache++;
      continue;
    }
    const article = articleData(html);
    if (typeof article.body !== "string" || !article.body.trim() || article.bottomLink) {
      postsMissingCache++;
      continue;
    }
    report.links = report.links.filter((row) => row.postUrl !== metadata.postUrl);
    report.links.push(...extractLinks(article.body, metadata));
    postsRecovered++;
  }
  report.linkHistoryVersion = 3;
  report.historyRecovery = { postsRecovered, postsMissingCache };
  normalizeReport(report);
}

export async function updateReport(
  report: Report,
  index: Record<string, unknown>,
  getArticle: (url: string, cached: boolean) => Promise<string>,
  checkpoint: () => Promise<void>,
  refreshPosts = false,
  signal?: AbortSignal,
) {
  const posts = parseIndex(index);
  report.discoveredPosts = posts.length;
  report.complete = false;
  const publicationDates = new Map(posts.map((entry) => [entry.postUrl, entry.date]));
  normalizeReport(report, publicationDates);

  for (const metadata of posts) {
    signal?.throwIfAborted();
    const previous = report.posts.find((entry) => entry.postUrl === metadata.postUrl);
    if (previous?.status === "read" && !previous.error && !refreshPosts) {
      report.skippedPostsThisRun++;
      continue;
    }

    let result: ArticleResult;
    let failure: { cause: unknown } | undefined;
    try {
      result = { links: parseArticle(await getArticle(metadata.postUrl, previous === undefined), metadata) };
    } catch (cause) {
      result = { error: errorMessage(cause) || "Article processing failed" };
      failure = { cause };
    }
    Object.assign(report, applyArticleResult(report, metadata, result, publicationDates));
    await checkpoint();

    if (failure) {
      signal?.throwIfAborted();
      const { cause } = failure;
      if (
        cause instanceof ShopRequestError ||
        (cause instanceof HttpError && [401, 403, 429].includes(cause.status)) ||
        (cause instanceof Error && cause.name === "AbortError")
      )
        throw cause;
    }
  }
  report.complete = posts.every((metadata) =>
    report.posts.some((entry) => entry.postUrl === metadata.postUrl && entry.status === "read" && !entry.error),
  );
}

const newsFlags = {
  offline,
  fetch,
  output: Flag.String("output").pipe(Flag.withDefault("scripts/news")),
  cache: Flag.String("cache").pipe(Flag.withDefault(".cache/kingdom-death-news")),
  delay: Flag.String("delay").pipe(Flag.withDefault("61")),
  "request-cache": optionalString("request-cache"),
  "refresh-posts": Flag.Boolean("refresh-posts").pipe(Flag.withDefault(false)),
};
export type RefreshOptions = {
  output?: string;
  cache?: string;
  requestCache?: string;
  fetch?: boolean;
  refreshPosts?: boolean;
  signal?: AbortSignal;
  delay?: number;
  downloader?: Pick<Downloader, "get" | "requests">;
};

export class NewsRefreshError extends Error {
  readonly report: Report;
  constructor(report: Report) {
    super(`News refresh incomplete: ${report.errors.join("; ") || "one or more articles failed"}`);
    this.report = report;
  }
}

export async function refreshNews(options: RefreshOptions = {}): Promise<Report> {
  const output = options.output ?? "scripts/news";
  const cache = options.cache ?? ".cache/kingdom-death-news";
  const delay = options.delay ?? 61;
  if (!Number.isFinite(delay) || delay < 61) throw new Error("--delay must be a finite number of at least 61 seconds");

  options.signal?.throwIfAborted();
  return withOutputLock(output, async () => {
    options.signal?.throwIfAborted();
    const { report, save } = await readCheckpoint(output);
    await recoverCachedHistory(report, cache);
    const downloader =
      options.downloader ??
      new Downloader({ cache, delay, requestCache: options.requestCache, offline: !options.fetch, signal: options.signal });
    let checkpointFailed = false;
    const checkpoint = async () => {
      report.requestsThisRun = downloader.requests;
      try {
        await save(report);
      } catch (error) {
        checkpointFailed = true;
        throw error;
      }
    };

    await checkpoint();
    try {
      const index = pageData(await downloader.get(newsUrl, false));
      await updateReport(
        report,
        index,
        (url, cached) => {
          options.signal?.throwIfAborted();
          return downloader.get(url, options.fetch ? false : cached);
        },
        checkpoint,
        options.refreshPosts,
        options.signal,
      );
    } catch (error) {
      if (checkpointFailed || options.signal?.aborted) throw error;
      report.complete = false;
      report.errors.push(errorMessage(error));
      if (error instanceof ShopRequestError) throw error;
    } finally {
      // Preserve completed work on cancellation. A failed publication must be resumed from disk.
      if (!checkpointFailed) {
        report.finishedAt = new Date().toISOString();
        await checkpoint();
      }
    }
    if (!report.complete) throw new NewsRefreshError(report);
    return report;
  });
}

async function runNews(values: Command.Command.Config.Infer<typeof newsFlags>, signal: AbortSignal) {
  const report = await refreshNews({
    output: values.output,
    cache: values.cache,
    requestCache: values["request-cache"],
    fetch: !offlineMode(values),
    refreshPosts: values["refresh-posts"],
    delay: Number(values.delay),
    signal,
  }).catch((error: unknown) => {
    if (!(error instanceof NewsRefreshError)) throw error;
    console.error(error.message);
    process.exitCode = 1;
    return error.report;
  });
  console.log(
    `${report.complete ? "Complete" : "PARTIAL"}: ${report.links.length} links, ${report.skippedPostsThisRun} posts skipped, ${report.processedPostsThisRun} processed, ${report.removedLinksThisRun} links removed, ${report.requestsThisRun} requests.`,
  );
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runCommand(Command.make("scrape:news", newsFlags, (values) => workflow((signal) => runNews(values, signal))));
}
