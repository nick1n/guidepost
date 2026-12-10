import { Predicate, Result, Schema, Struct, type Effect } from "effect";

export type PreferenceRecord<T extends object, E> = {
  readonly key: string;
  readonly name: string;
  readonly defaults: T;
  readonly decode: (input: unknown) => Result.Result<T, Schema.SchemaError>;
  readonly error: (operation: "load" | "save", cause: unknown) => E;
};

export type PreferenceStore<T extends object, E> = {
  load(): Effect.Effect<T, E>;
  save(patch: Partial<T>): Effect.Effect<void, E>;
  saveIfNull?(patch: Partial<T>): Effect.Effect<Partial<T>, E>;
  close(): void;
};

export function fieldsWithNullValues<T extends object>(current: T, patch: Partial<T>): Partial<T> {
  const result: Partial<T> = {};
  for (const key of Object.keys(patch) as (keyof T)[]) {
    if (current[key] === null) result[key] = patch[key];
  }
  return result;
}

const recordContainer = Schema.Unknown.check(
  Schema.makeFilter(
    (input) => Predicate.isObject(input) && (Object.getPrototypeOf(input) === Object.prototype || Object.getPrototypeOf(input) === null),
    { expected: "a plain preference record" },
  ),
);

/** Default absent fields, validate present values (including undefined), and retain unknown fields on saves. */
export function definePreferenceRecord<Fields extends Record<string, Schema.ConstraintDecoder<unknown>>, E>({
  schema,
  ...record
}: Omit<PreferenceRecord<Schema.Struct<Fields>["Type"], E>, "decode"> & {
  schema: Schema.Struct<Fields>;
}): PreferenceRecord<Schema.Struct<Fields>["Type"], E> {
  const decode = Schema.decodeUnknownResult(
    recordContainer.pipe(
      Schema.decodeTo(
        Schema.StructWithRest(schema.mapFields(Struct.map(Schema.optionalKey)), [Schema.Record(Schema.String, Schema.Unknown)]),
      ),
    ),
  );
  return {
    ...record,
    decode: (input) => Result.map(decode(input), (values) => ({ ...record.defaults, ...values })),
  };
}
