import { Schema } from "effect";

const CapturedOn = Schema.String.check(Schema.isPattern(/^\d{4}-\d{2}-\d{2}$/));
const ListingCopy = Schema.Struct({ title: Schema.NonEmptyString, html: Schema.String });
export type ShopListingCopy = typeof ListingCopy.Type;

const { title, html } = ListingCopy.fields;
const ListingVersion = Schema.Struct({ title, capturedOn: CapturedOn, html });
export type ShopListingVersion = typeof ListingVersion.Type;

export const ShopListingsSnapshot = Schema.Struct({
  capturedOn: CapturedOn,
  listings: Schema.Record(
    Schema.String,
    Schema.Struct({
      title,
      capturedOn: Schema.optionalKey(CapturedOn),
      html,
      history: Schema.optionalKey(Schema.Array(ListingVersion)),
      // Read snapshots published before the full history was available.
      previous: Schema.optionalKey(ListingVersion),
    }),
  ),
});
export type ShopListingsSnapshot = typeof ShopListingsSnapshot.Type;
