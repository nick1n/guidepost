type Revision = string | number;

/** Check the current record inside the transaction that will write its replacement. */
export function assertRevision(
  current: unknown,
  { expected, whenMissing }: { expected: Revision; whenMissing?: Revision },
  conflict: () => Error,
) {
  const matches =
    current === undefined
      ? expected === whenMissing
      : typeof current === "object" && current !== null && "revision" in current && current.revision === expected;
  if (!matches) throw conflict();
}
