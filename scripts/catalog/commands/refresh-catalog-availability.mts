import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Command } from "effect/cli";
import { catalog, offline, fetch, offlineMode, runCommand, workflow } from "../cli.mts";
import { refreshAvailability } from "../shop-publication.mts";

export { refreshAvailability };

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runCommand(
    Command.make("catalog:availability", { catalog, offline, fetch }, (values) =>
      workflow(async (signal) => {
        const result = await refreshAvailability({ ...values, offline: offlineMode(values), signal });
        console.log(`${result.products} products across ${result.pages} pages saved in ${result.folder}`);
        console.log(`${result.available} available editions; ${result.changed} availability changes. Catalog: ${result.catalog}`);
        console.log(`${result.unmatched.length} editions could not be matched by URL and variant; details: availability-refresh.json`);
      }),
    ),
  );
}
