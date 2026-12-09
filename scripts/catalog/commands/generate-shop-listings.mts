import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Command } from "effect/cli";
import { catalog, runCommand, workflow } from "../cli.mts";
import { generateShopListings } from "../shop-publication.mts";

export { generateShopListings };

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runCommand(
    Command.make("catalog:descriptions", { catalog }, (values) =>
      workflow(async (signal) => {
        const { checkedAt, products } = await generateShopListings({ ...values, signal });
        console.log(`Published shop descriptions from the ${checkedAt.slice(0, 10)} snapshot (${products} products).`);
      }),
    ).pipe(Command.withDescription("Validate and publish shop descriptions from the saved snapshot.")),
  );
}
