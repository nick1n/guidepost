import { Predicate, Result, Schema, Struct, type Effect } from "effect";
import { DatabaseInvalidated } from "../database/errors.ts";

export const preferenceStorageErrorFields = {
  operation: Schema.Literals(["load", "save"]),
  cause: Schema.Defect(),
};

type PreferenceStorageOperation = typeof preferenceStorageErrorFields.operation.Type;

export function preferenceStorageMessage(subject: string, { operation, cause }: { operation: PreferenceStorageOperation; cause: unknown }) {
  if (cause instanceof DatabaseInvalidated) return cause.message;
  return operation === "load"
    ? `${subject} preferences could not be loaded on this device.`
    : `${subject} preference changed, but could not be saved on this device.`;
}

type PreferenceRecordOptions<T extends object, E> = {
  readonly key: string;
  readonly name: string;
  readonly defaults: T;
  readonly error: (operation: PreferenceStorageOperation, cause: unknown) => E;
};

export type PreferenceRecord<T extends object, E> = PreferenceRecordOptions<T, E> & {
  readonly decode: (input: unknown) => Result.Result<T, Schema.SchemaError>;
};

export type PreferenceStore<T extends object, E> = {
  load(): Effect.Effect<T, E>;
  save(patch: Partial<T>): Effect.Effect<void, E>;
  saveIfNull?(patch: Partial<T>): Effect.Effect<Partial<T>, E>;
};

export type PreferenceStoreFor<R extends PreferenceRecord<object, unknown>> = PreferenceStore<R["defaults"], ReturnType<R["error"]>>;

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
}: PreferenceRecordOptions<Schema.Struct<Fields>["Type"], E> & {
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
