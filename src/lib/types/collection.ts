import { Result, Schema, SchemaIssue } from "effect";

export const copyNumberMaximum = 9999;
export const CopyNumberSchema = Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: copyNumberMaximum }));

export const EntryStateSchema = Schema.Struct({
  owned: Schema.optionalKey(Schema.Boolean),
  missing: Schema.optionalKey(Schema.Boolean),
  wished: Schema.optionalKey(Schema.Boolean),
  copyNumber: Schema.optionalKey(CopyNumberSchema),
});

export interface EntryState extends Schema.Schema.Type<typeof EntryStateSchema> {}

const KeyPartsSchema = Schema.fromJsonString(Schema.Tuple([Schema.NonEmptyString, Schema.NonEmptyString]));
const decodeKey = Schema.decodeUnknownResult(KeyPartsSchema);

export const CollectionEntryStatesSchema = Schema.Record(Schema.String, EntryStateSchema);
export const CollectionSnapshotSchema = CollectionEntryStatesSchema.check(
  Schema.makeFilter((state) => Object.keys(state).every((key) => Result.isSuccess(parseCollectionKey(key))), {
    message: "Collection entries must use canonical content and edition ID keys.",
  }),
);
export type CollectionSnapshot = Schema.Schema.Type<typeof CollectionSnapshotSchema>;
export type CollectionPatch = Record<string, Omit<EntryState, "copyNumber"> & { copyNumber?: number | undefined }>;

export function normalizeEntry(entry: EntryState): EntryState {
  return {
    ...(entry.owned ? { owned: true } : {}),
    ...(entry.wished ? { wished: true } : {}),
    ...(entry.missing ? { missing: true } : {}),
    ...(entry.copyNumber === undefined ? {} : { copyNumber: entry.copyNumber }),
  };
}

export function normalizeSnapshot(snapshot: CollectionSnapshot): CollectionSnapshot {
  return Object.fromEntries(
    Object.entries(snapshot).flatMap(([key, entry]) => {
      const normalized = normalizeEntry(entry);
      return Object.keys(normalized).length ? [[key, normalized]] : [];
    }),
  );
}

export function collectionKey(contentId: string, editionId: string) {
  return JSON.stringify([contentId, editionId]);
}

export function parseCollectionKey(key: string) {
  const decoded = decodeKey(key);
  if (Result.isFailure(decoded) || collectionKey(...decoded.success) === key) return decoded;
  return Result.fail(
    new Schema.SchemaError(
      new SchemaIssue.InvalidValue({ message: "Expected a canonical JSON tuple containing a content ID and edition ID." }, key),
    ),
  );
}

export function entryId(ownerId: string, contentId: string, editionId: string) {
  return JSON.stringify([ownerId, contentId, editionId]);
}
