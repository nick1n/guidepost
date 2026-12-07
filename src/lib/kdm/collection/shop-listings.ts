import { Effect, Schema } from "effect";
import { HttpClient, HttpClientResponse } from "effect/http";
import { ShopListingsSnapshot } from "#lib/types/shop-listings.ts";

export function historicalShopDescriptions(snapshot: ShopListingsSnapshot, handle: string) {
  if (!snapshot.historical || !Object.hasOwn(snapshot.historical, handle)) return [];
  return (snapshot.historical[handle] ?? [])
    .flatMap((alias) => {
      if (!Object.hasOwn(snapshot.listings, alias)) return [];
      const listing = snapshot.listings[alias];
      if (!listing) return [];
      let label = "Preorder";
      if (alias.startsWith("kickstarter-")) {
        label = alias.startsWith("kickstarter-preorder-") ? "Kickstarter preorder" : "Kickstarter";
      }
      const { title, html, capturedOn = snapshot.capturedOn } = listing;
      const copies = [{ title, html, capturedOn }, ...(listing.history ?? (listing.previous ? [listing.previous] : []))];
      return copies
        .filter((copy) => copy.html.trim())
        .map((copy, index, versions) => ({
          ...copy,
          label: versions.length > 1 ? `${label} ${versions.length - index}` : label,
        }));
    })
    .sort((left, right) => right.capturedOn.localeCompare(left.capturedOn));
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
