import { Effect, Schema } from "effect";
import { cardFilename, cardTextLimits } from "./card-model";
import { downloadCardFile } from "./card-download";
import { CardSnapshot, SnapshotImage } from "./card-snapshot";

const EditableCard = Schema.Struct({
  ...CardSnapshot.fields,
  format: Schema.Literal("guidepost-reference-card"),
  version: Schema.Literal(1),
  image: Schema.optionalKey(
    Schema.Struct({
      ...SnapshotImage.fields,
      source: Schema.Uint8ArrayFromBase64,
      mediaType: Schema.String,
    }),
  ),
});

const ImportableCardFields = Schema.Struct({
  ...CardSnapshot.fields.card.fields,
  title: Schema.String.check(Schema.isMaxLength(cardTextLimits.title)),
  subtitle: Schema.String.check(Schema.isMaxLength(cardTextLimits.subtitle)),
  content: Schema.String.check(Schema.isMaxLength(cardTextLimits.content)),
  footer: Schema.String.check(Schema.isMaxLength(cardTextLimits.footer)),
});

class EditableCardError extends Schema.TaggedError<EditableCardError>()("EditableCardError", {
  message: Schema.String,
  cause: Schema.Defect(),
}) {}

const encodeError = (cause: unknown) => new EditableCardError({ message: "Could not create the editable card file.", cause });
const readError = (cause: unknown) => new EditableCardError({ message: "Could not open that file as an editable reference card.", cause });
const encode = Schema.encodeEffect(Schema.fromJsonString(EditableCard));
const decode = Schema.decodeUnknownEffect(
  Schema.fromJsonString(Schema.Struct({ ...EditableCard.fields, card: ImportableCardFields, baseline: ImportableCardFields })),
  { onExcessProperty: "error" },
);

export const createEditableCard = Effect.fn("ReferenceCards.createEditableCard")(function* ({ image, ...fields }: CardSnapshot) {
  const document = { ...fields, format: "guidepost-reference-card", version: 1 } as const;
  if (!image) {
    const json = yield* encode(document).pipe(Effect.mapError(encodeError));
    return new Blob([json], { type: "application/json" });
  }
  const bytes = yield* Effect.tryPromise({ try: () => image.source.arrayBuffer(), catch: encodeError });
  const json = yield* encode({
    ...document,
    image: { ...image, source: new Uint8Array(bytes), mediaType: image.source.type },
  }).pipe(Effect.mapError(encodeError));
  return new Blob([json], { type: "application/json" });
});

export const readEditableCard = Effect.fn("ReferenceCards.readEditableCard")(function* (file: Blob) {
  const json = yield* Effect.tryPromise({ try: () => file.text(), catch: readError });
  const { format: _format, version: _version, image, ...fields } = yield* decode(json).pipe(Effect.mapError(readError));
  if (!image) return fields;

  const { source, mediaType, ...placement } = image;
  return { ...fields, image: { ...placement, source: new Blob([source.slice()], { type: mediaType }) } };
});

export const downloadEditableCard = Effect.fn("ReferenceCards.downloadEditableCard")(function* (snapshot: CardSnapshot) {
  const file = yield* createEditableCard(snapshot);
  yield* downloadCardFile(file, cardFilename(snapshot.card.title, "json"), "The editable card download could not be started.");
});
