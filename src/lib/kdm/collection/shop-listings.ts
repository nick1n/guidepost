import { Effect, Schema } from "effect";
import { HttpClient, HttpClientResponse } from "effect/http";
import { ShopListingsSnapshot } from "#lib/types/shop-listings.ts";

export type ShopListingSelection = {
  descriptionIds: readonly string[];
  handle: string | undefined;
  url: string | undefined;
};

function historicalLabel(id: string) {
  if (id.startsWith("kickstarter-preorder-")) return "Kickstarter preorder";
  if (id.startsWith("kickstarter-")) return "Kickstarter";
  if (id.startsWith("preorder-") || id.endsWith("-preorder")) return "Preorder";
  return "Earlier listing";
}

export function shopDescriptionVersions(snapshot: ShopListingsSnapshot, { descriptionIds, handle }: ShopListingSelection) {
  return descriptionIds.flatMap((id) => {
    const listing = Object.hasOwn(snapshot.listings, id) ? snapshot.listings[id] : undefined;
    if (!listing) return [];
    const { title, html, capturedOn = snapshot.capturedOn } = listing;
    const history = listing.history ?? (listing.previous ? [listing.previous] : []);
    const latest = { title, html, capturedOn };
    if (id === handle) {
      return [
        ...(html.trim() ? [{ ...latest, label: "Latest" }] : []),
        ...history
          .filter((copy) => copy.html.trim())
          .map((copy, index, copies) => ({
            ...copy,
            label: copies.length === 1 ? "Previous" : `Version ${copies.length - index}`,
          })),
      ];
    }

    const label = historicalLabel(id);
    return [latest, ...history]
      .filter((copy) => copy.html.trim())
      .map((copy, index, copies) => ({
        ...copy,
        label: copies.length > 1 ? `${label} ${copies.length - index}` : label,
      }));
  });
}

class ShopListingsError extends Schema.TaggedError<ShopListingsError>()("ShopListingsError", {
  message: Schema.String,
  cause: Schema.Defect(),
}) {}

export const readShopDescriptions = Effect.fn("ShopListings.read")((url: string) =>
  HttpClient.get(url).pipe(
    Effect.flatMap(HttpClientResponse.filterStatusOk),
    Effect.flatMap(HttpClientResponse.schemaBodyJson(ShopListingsSnapshot)),
    Effect.mapError((cause) => new ShopListingsError({ message: "The saved shop listing could not be loaded.", cause })),
  ),
);
