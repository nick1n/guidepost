import core from "#static/kdm/data/core.json";
import { gameplayIconClass } from "#lib/kdm/gameplay-icon.ts";
import { parseMarkdown } from "#lib/markdown.ts";
import type { KingdomDeathMonsterSchema } from "#lib/types/gen/kdm-gameplay.d.ts";
import type { PageServerLoad } from "./$types";

type Innovation = NonNullable<KingdomDeathMonsterSchema["innovation"]>[string];
type Action = NonNullable<Innovation["action"]>[string];
type PreviewAction = Omit<Action, "cost" | "prompts"> & {
  cost?: Action["cost"];
  prompts?: { r?: number | number[] | string; q?: string }[];
};
const innovations = core.innovation as Record<string, Omit<Innovation, "action"> & { action?: Record<string, PreviewAction> }>;
const mirrorScales = { x: "-1 1", y: "1 -1", both: "-1 -1" };

function rollLabel(roll: number | number[] | string | undefined) {
  if (!Array.isArray(roll)) return roll?.toString() ?? "";
  return roll.length === 1 ? `${roll[0]}+` : roll.join("-");
}

export const load = (() => ({
  cards: Object.entries(innovations)
    .slice(-4)
    .map(([id, card]) => {
      const blocks = parseMarkdown(card.description ?? "");
      return {
        id,
        name: card.name,
        source: card.source,
        keywords: card.keywords?.map((keyword) => keyword.replaceAll("-", " ")).join(", "),
        description: card.description,
        highlight: blocks.some((block) => block.kind === "highlight" && block.text === card.highlight) ? undefined : card.highlight,
        artwork: gameplayIconClass(card.icon),
        artworkRotation: typeof card.icon === "object" ? card.icon.rotate : undefined,
        artworkScale: typeof card.icon === "object" && card.icon.mirror ? mirrorScales[card.icon.mirror] : undefined,
        actions: Object.entries(card.action ?? {}).flatMap(([actionId, action]) => {
          const costs = action.cost ?? [];
          const prompts = action.prompts?.map(({ r, q }) => ({ label: rollLabel(r), text: q ?? "" }));
          const repeatsTable =
            prompts &&
            !action.name &&
            !action.description &&
            !costs.length &&
            blocks.some(
              (block) =>
                block.kind === "table" &&
                block.rows.length === prompts.length &&
                block.rows.every(({ label, text }, index) => label === prompts[index].label && text === prompts[index].text),
            );
          if (repeatsTable) return [];
          return [
            {
              headingId: `${id}-${actionId}`,
              name: action.name ?? card.name,
              description: action.description,
              endeavors: costs.reduce((total, cost) => {
                if (cost === "endeavor") return total + 1;
                if (typeof cost === "object" && cost.token === "endeavor") return total + (cost.x ?? 1);
                return total;
              }, 0),
              prompts,
            },
          ];
        }),
      };
    }),
})) satisfies PageServerLoad;
