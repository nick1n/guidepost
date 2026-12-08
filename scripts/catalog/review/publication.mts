import { Predicate, Schema } from "effect";
import { createHash, randomUUID } from "node:crypto";
import { link, mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { readOptional } from "#scripts/read-optional.mts";
import { digest } from "../inputs.mts";
import { catalogTemp } from "../paths.mts";
import { publicationBytes, PublicationError, publishFiles, type PublicationBaseline, type PublicationFile } from "../publication.mts";
import { catalogValidation, hash, parseReview, type Review } from "./schema.mts";

const planSchema = Schema.fromJsonString(
  Schema.Struct({
    version: Schema.Literals([1, 2]),
    catalogPath: Schema.NonEmptyString,
    newsPath: Schema.NullOr(Schema.NonEmptyString),
    reviewHash: hash,
    guards: Schema.Array(Schema.Struct({ path: Schema.NonEmptyString, baseline: Schema.NullOr(hash), message: Schema.String })),
    outputs: Schema.Array(Schema.Struct({ path: Schema.NonEmptyString, bytes: Schema.Uint8ArrayFromBase64 })),
    validation: catalogValidation,
  }),
);
const envelopeSchema = Schema.fromJsonString(Schema.Struct({ content: Schema.String, checksum: hash }));
const encodePlan = Schema.encodeSync(planSchema);
const decodePlan = Schema.decodeUnknownSync(planSchema, { onExcessProperty: "error" });
const decodeEnvelope = Schema.decodeUnknownSync(envelopeSchema, { onExcessProperty: "error" });
type Plan = typeof planSchema.Type;
type ReviewPublication = {
  files: readonly PublicationFile[];
  baselines: readonly { path: string; text: string | undefined; message: string }[];
  validation: Review["validation"];
};

export function reviewFingerprint(review: Review) {
  // A CLI reload can reconstruct the review with a different property order.
  return digest(
    JSON.stringify(review, (_key, value: unknown) =>
      Predicate.isObject(value)
        ? Object.fromEntries(
            Object.keys(value)
              .sort()
              .map((key) => [key, value[key]]),
          )
        : value,
    ),
  );
}

async function provisionText(path: string, text: string, signal?: AbortSignal) {
  const temporary = `${path}.${randomUUID()}.tmp`;
  await mkdir(dirname(path), { recursive: true });
  try {
    signal?.throwIfAborted();
    await writeFile(temporary, text, { encoding: "utf8", flag: "wx", flush: true });
    signal?.throwIfAborted();
    try {
      // Install only a complete file. A competing invocation must use the winner's bytes.
      await link(temporary, path);
      return text;
    } catch (cause) {
      if (!(cause instanceof Error && "code" in cause && cause.code === "EEXIST")) throw cause;
      return await readFile(path, "utf8");
    }
  } finally {
    await unlink(temporary).catch((cause: NodeJS.ErrnoException) => {
      if (cause.code !== "ENOENT") throw cause;
    });
  }
}

function resumeCommand(reviewPath: string, { catalogPath, newsPath }: Plan) {
  const quote = (value: string) => `'${value.replaceAll("'", process.platform === "win32" ? "''" : "'\\''")}'`;
  return `pnpm catalog:apply --review ${quote(reviewPath)} --catalog ${quote(catalogPath)}${
    newsPath === null ? "" : ` --news ${quote(dirname(newsPath))}`
  }`;
}

function readPlan(text: string, path: string, context: Pick<Plan, "catalogPath" | "newsPath" | "reviewHash">) {
  try {
    const { content, checksum } = decodeEnvelope(text);
    if (digest(content) !== checksum) throw new Error("Publication plan checksum does not match.");
    const plan = decodePlan(content);
    if (plan.catalogPath !== context.catalogPath || plan.newsPath !== context.newsPath || plan.reviewHash !== context.reviewHash)
      throw new Error("Publication plan belongs to a different review or workspace.");
    return plan;
  } catch (cause) {
    throw new Error(`Invalid catalog review publication plan at ${path}.`, { cause });
  }
}

async function publishPlan(plan: Plan, journal: { path: string; text: string }, signal?: AbortSignal) {
  const outputs = new Map(plan.outputs.map((output) => [output.path, output.bytes]));
  const complete = new Set<string>();
  const baselines: PublicationBaseline[] = [];
  try {
    for (const { path, baseline, message } of plan.guards) {
      signal?.throwIfAborted();
      const current = await readFile(path).catch((cause: NodeJS.ErrnoException) => {
        if (cause.code === "ENOENT") return undefined;
        throw cause;
      });
      const intended = outputs.get(path);
      if (current !== undefined && intended !== undefined && current.equals(intended)) complete.add(path);
      else if ((current === undefined ? null : createHash("sha256").update(current).digest("hex")) !== baseline) throw new Error(message);
      baselines.push({ path, bytes: current, message });
    }
  } catch (cause) {
    throw new PublicationError(cause, [], [...outputs.keys()], []);
  }
  baselines.push({ ...journal, message: "Catalog review publication plan changed during application." });
  await publishFiles(
    plan.outputs.filter(({ path }) => !complete.has(path)),
    { baselines, signal },
  );
  return plan.validation;
}

export async function publishReview(
  root: string,
  newsPath: string | undefined,
  review: Review,
  prepare: (reviewHash: string) => Promise<ReviewPublication>,
  signal?: AbortSignal,
) {
  const reviewHash = reviewFingerprint(review);
  const directory = join(catalogTemp(root), "reports/review-publications");
  const path = join(directory, `${reviewHash}.json`);
  const snapshotPath = join(directory, `${reviewHash}.review.json`);
  const snapshot = JSON.stringify(review, null, 2) + "\n";
  const context = { catalogPath: resolve(root), newsPath: newsPath === undefined ? null : resolve(newsPath), reviewHash };
  let text = await readOptional(path);
  if (text === undefined) {
    const prepared = await prepare(reviewHash);
    if (!prepared.files.length) {
      await publishFiles([], { baselines: prepared.baselines, signal });
      return prepared.validation;
    }

    const guards = prepared.baselines.map(({ path, text, message }) => ({
      path: resolve(path),
      baseline: text === undefined ? null : digest(text),
      message,
    }));
    const guarded = new Set(guards.map(({ path }) => path));
    const outputs = [];
    const paths = prepared.files.map((file) => resolve(file.path));
    if (new Set(paths).size !== paths.length) throw new Error("Publication repeats an output path.");
    try {
      for (const file of prepared.files) {
        signal?.throwIfAborted();
        const path = resolve(file.path);
        outputs.push({ path, bytes: await publicationBytes({ ...file, path }) });
        if (!guarded.has(path)) guards.push({ path, baseline: null, message: `Publication destination already exists at ${path}.` });
      }
      const content = encodePlan({ ...context, version: 2, guards, outputs, validation: prepared.validation });
      text = await provisionText(path, JSON.stringify({ content, checksum: digest(content) }), signal);
    } catch (cause) {
      throw new PublicationError(cause, [], paths, []);
    }
  }
  const plan = readPlan(text, path, context);
  if (plan.version === 1 && review.date === "tags-only") {
    throw new Error(
      "This older tag review publication plan may include shop description changes. Prepare a fresh review with pnpm catalog:tags.",
    );
  }

  try {
    const saved = (await readOptional(snapshotPath)) ?? (await provisionText(snapshotPath, snapshot, signal));
    if (reviewFingerprint(parseReview(saved)) !== reviewHash)
      throw new Error("Saved review fingerprint does not match its publication plan.");
  } catch (cause) {
    throw new Error(`Could not verify the saved catalog review at ${snapshotPath}.`, { cause });
  }

  try {
    return await publishPlan(plan, { path, text }, signal);
  } catch (cause) {
    if (cause instanceof PublicationError)
      cause.message += `\nTo resume after resolving the failure, run:\n${resumeCommand(snapshotPath, plan)}`;
    throw cause;
  }
}
