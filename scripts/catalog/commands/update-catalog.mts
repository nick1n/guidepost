import { mkdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Option } from "effect";
import { Command, Flag } from "effect/cli";
import { optionalString, offline, fetch, offlineMode, runCommand, workflow } from "../cli.mts";
import { prepareUpdate, summarizeReview } from "../review/prepare.mts";
import { ShopClient, ShopRequestError, shopRequestHeaders } from "../shop.mts";
import { productsPageUrl } from "../snapshot.mts";

async function diagnoseShopPage(page: number, signal: AbortSignal) {
  const client = new ShopClient({ refresh: true, diagnostics: true, signal });
  const folder = "temp/kdm-catalog/reports";
  await mkdir(folder, { recursive: true });
  try {
    await client.get(productsPageUrl(page));
  } finally {
    const request = client.requests[0];
    if (request?.status !== undefined) {
      const path = join(folder, `shop-page-${page}-${request.startedAt.replaceAll(":", "-")}.json`);
      await writeFile(path, JSON.stringify(request, null, 2) + "\n", { encoding: "utf8", flag: "wx" });
      console.log(`Shop diagnostics: ${path}`);
    }
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runCommand(
    Command.make(
      "catalog:update",
      {
        catalog: optionalString("catalog"),
        news: optionalString("news"),
        cache: optionalString("cache"),
        "news-cache": optionalString("news-cache"),
        "refresh-posts": Flag.Boolean("refresh-posts").pipe(Flag.withDefault(false)),
        diagnoseShopPage: Flag.Literals("diagnose-shop-page", ["1", "2", "3"]).pipe(
          Flag.withDescription("Fetch only this products page and save response diagnostics. Requires --fetch."),
          Flag.optional,
          Flag.map(Option.getOrUndefined),
        ),
        shopRequestHeaders: Flag.Boolean("shop-request-headers").pipe(
          Flag.withDefault(false),
          Flag.withDescription("Print fresh shop request headers as JSON and exit without fetching or staging."),
        ),
        offline,
        fetch,
      },
      (values) =>
        workflow(async (signal) => {
          if (values.diagnoseShopPage) {
            const page = Number(values.diagnoseShopPage);
            if (values.shopRequestHeaders || !values.fetch || values.offline) {
              throw new ShopRequestError({
                url: productsPageUrl(page),
                message: "Use --diagnose-shop-page with --fetch and without --offline or --shop-request-headers.",
              });
            }
            return diagnoseShopPage(page, signal);
          }
          if (values.shopRequestHeaders) {
            console.log(JSON.stringify(shopRequestHeaders("https://shop.kingdomdeath.com/products.json"), null, 2));
            return;
          }
          const result = await prepareUpdate({
            ...values,
            newsCache: values["news-cache"],
            refreshPosts: values["refresh-posts"],
            fetch: !offlineMode(values),
            signal,
          });
          console.log(`${result.announcements} unimported announcements. ${summarizeReview(result.review)}`);
          console.log(`Review: ${result.path}`);
          console.log(
            result.review.unresolved.length
              ? "Resolve mappings and tags, then rerun catalog:update using saved evidence."
              : "Review the changes, then run pnpm catalog:apply.",
          );
        }),
    ).pipe(Command.withDescription("Monthly news and product update. Stages a review; --fetch refreshes news and the shop snapshot.")),
  );
}
