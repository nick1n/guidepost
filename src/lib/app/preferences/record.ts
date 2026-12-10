import { Predicate, Result, Schema, Struct } from "effect";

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
export function preferenceDecoder<Fields extends Record<string, Schema.ConstraintDecoder<unknown>>>(
  schema: Schema.Struct<Fields>,
  defaults: Schema.Struct<Fields>["Type"],
) {
  const decode = Schema.decodeUnknownResult(
    recordContainer.pipe(
      Schema.decodeTo(
        Schema.StructWithRest(schema.mapFields(Struct.map(Schema.optionalKey)), [Schema.Record(Schema.String, Schema.Unknown)]),
      ),
    ),
  );
  return (input: unknown) => Result.map(decode(input), (record) => ({ ...defaults, ...record }));
}
