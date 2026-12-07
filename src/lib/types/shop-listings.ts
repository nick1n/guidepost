import { Schema } from "effect";

const CapturedOn = Schema.String.check(Schema.isPattern(/^\d{4}-\d{2}-\d{2}$/));
const ListingCopy = Schema.Struct({ title: Schema.NonEmptyString, html: Schema.String });
export type ShopListingCopy = typeof ListingCopy.Type;

const ListingVersion = Schema.Struct({ ...ListingCopy.fields, capturedOn: CapturedOn });
export type ShopListingVersion = typeof ListingVersion.Type;

export const ShopListingsSnapshot = Schema.Struct({
  capturedOn: CapturedOn,
  historical: Schema.optionalKey(Schema.Record(Schema.String, Schema.Array(Schema.String))),
  listings: Schema.Record(
    Schema.String,
    Schema.Struct({
      ...ListingCopy.fields,
      capturedOn: Schema.optionalKey(CapturedOn),
      history: Schema.optionalKey(Schema.Array(ListingVersion)),
      // Read snapshots published before the full history was available.
      previous: Schema.optionalKey(ListingVersion),
    }),
  ),
});
export type ShopListingsSnapshot = typeof ShopListingsSnapshot.Type;
