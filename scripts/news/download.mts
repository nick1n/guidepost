import { readOptional } from "#scripts/read-optional.mts";
import { Effect, Schema } from "effect";
import { FetchHttpClient, HttpClient } from "effect/http";
import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { withShopRequest } from "../catalog/shop.mts";
import { withProgress } from "../catalog/progress.mts";
import { pageData } from "./parse.mts";

export function readCachedPage(cache: string, url: string) {
  return readOptional(cachePath(cache, url));
}

function cachePath(cache: string, url: string) {
  return join(cache, createHash("sha256").update(url).digest("hex") + ".html");
}

export class HttpError extends Error {
  status: number;
  constructor(status: number, url: string) {
    super(`HTTP ${status}: ${url}`);
    this.status = status;
  }
}

export class NewsRequestError extends Schema.TaggedError<NewsRequestError>()("NewsRequestError", { cause: Schema.Defect() }) {}
export const downloadNewsPage = Effect.fn("News.downloadPage")((url: string, options: { cache?: string; delay?: number } = {}) =>
  withShopRequest(
    url,
    () =>
      Effect.logInfo(`Fetching ${url}`).pipe(
        Effect.andThen(
          withProgress(
            `Fetching ${url}`,
            HttpClient.get(url, { headers: { "User-Agent": "Guidepost-News-Link-Exporter/2.0", Accept: "text/html" } }).pipe(
              Effect.flatMap((response) =>
                response.status >= 200 && response.status < 300
                  ? response.text.pipe(Effect.map((html) => ({ status: response.status, html })))
                  : Effect.succeed({ status: response.status, html: "" }),
              ),
            ),
          ),
        ),
        Effect.tap((response) => Effect.logInfo(`HTTP ${response.status} ${url}`)),
        Effect.timeout(40_000),
        Effect.mapError((cause) => new NewsRequestError({ cause })),
        Effect.provide(FetchHttpClient.layer),
        Effect.provideService(FetchHttpClient.RequestInit, { redirect: "error" }),
      ),
    options,
  ),
);

export class Downloader {
  requests = 0;
  constructor(
    options: { cache: string; delay: number; requestCache?: string; offline?: boolean; signal?: AbortSignal },
    download = downloadNewsPage,
  ) {
    if (!Number.isFinite(options.delay) || options.delay < 61) throw new Error("News requests require at least 61 seconds between starts");
    this.options = options;
    this.download = download;
  }
  private readonly download: typeof downloadNewsPage;
  private options: { cache: string; delay: number; requestCache?: string; offline?: boolean; signal?: AbortSignal };

  async get(url: string, cached = true) {
    const path = cachePath(this.options.cache, url);
    if (cached || this.options.offline) {
      const html = await readOptional(path);
      if (html !== undefined) return html;
    }
    if (this.options.offline) throw new Error("No cached news page: " + url + "; run pnpm scrape:news --fetch to download it.");
    this.requests++;
    try {
      const response = await Effect.runPromise(this.download(url, { cache: this.options.requestCache, delay: this.options.delay }), {
        signal: this.options.signal,
      });
      if (response.status < 200 || response.status >= 300) throw new HttpError(response.status, url);
      const html = response.html;
      pageData(html);
      await mkdir(this.options.cache, { recursive: true });
      await writeFile(path, html, "utf8");
      return html;
    } catch (error) {
      this.options.signal?.throwIfAborted();
      throw error;
    }
  }
}
