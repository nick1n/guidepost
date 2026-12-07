import { readFile } from "node:fs/promises";
import { extname, resolve } from "node:path";
import { parseArgs } from "node:util";
import { publishFiles } from "../publication.mts";
import { reviewPath } from "../review/apply.mts";
import { renderReviewHtml, type ReviewProposal } from "../review/html.mts";
import { parseReview } from "../review/schema.mts";

function isProposal(value: unknown): value is ReviewProposal {
  if (!value || typeof value !== "object") return false;
  return (
    "item" in value &&
    typeof value.item === "string" &&
    !!value.item.trim() &&
    "proposal" in value &&
    typeof value.proposal === "string" &&
    !!value.proposal.trim() &&
    "evidence" in value &&
    typeof value.evidence === "string" &&
    !!value.evidence.trim()
  );
}

const { values } = parseArgs({ options: { review: { type: "string" }, output: { type: "string" }, proposals: { type: "string" } } });
const path = resolve(values.review ?? reviewPath("static/kdm/catalog"));
const output = resolve(values.output ?? path.replace(/\.json$/i, "") + ".html");
if (
  extname(output).toLowerCase() !== ".html" ||
  [path, values.proposals && resolve(values.proposals)].some((input) => input?.toLowerCase() === output.toLowerCase())
) {
  throw new Error("Choose a separate .html output path.");
}
const text = await readFile(path, "utf8");
const review = parseReview(text);
const proposalText = values.proposals ? await readFile(values.proposals, "utf8") : undefined;
const proposals: unknown = proposalText === undefined ? [] : JSON.parse(proposalText);
if (!Array.isArray(proposals) || !proposals.every(isProposal)) {
  throw new Error("Review proposals must be an array with item, proposal, and evidence text in each entry.");
}
await publishFiles([{ path: output, bytes: Buffer.from(renderReviewHtml(review, proposals), "utf8") }], {
  baselines: [
    { path, text, message: "The staged review changed during rendering. Regenerate the HTML." },
    ...(values.proposals ? [{ path: values.proposals, text: proposalText, message: "Review proposals changed during rendering." }] : []),
  ],
});
console.log(`HTML review written to ${output}`);
