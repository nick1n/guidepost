import { icons as game } from "@iconify-json/game-icons";
import { icons as lucide } from "@iconify-json/lucide";
import { symbols } from "../showdown-preview.ts";
import layout from "./parallel.html?raw";

export const prerender = true;
export const trailingSlash = "always";

const controls = symbols(lucide, [
  "menu",
  "x",
  "check",
  "chevron-right",
  "chevron-left",
  "chevron-down",
  "undo-2",
  "arrow-left-right",
  "plus",
  "minus",
  "maximize-2",
  "circle-check",
  "circle-arrow-up",
]);
const equipment = symbols(game, [
  "fist",
  "brain",
  "flame",
  "drop",
  "stone-spear",
  "bracers",
  "skirt",
  "horned-helm",
  "leather-vest",
  "greaves",
  "bandage-roll",
  "broadsword",
  "battle-axe",
  "pocket-bow",
  "hook-swords",
  "bleeding-wound",
  "pointy-sword",
]);

export function GET() {
  return new Response(
    layout.replace("<!-- symbols -->", () => controls + equipment),
    {
      headers: { "Content-Type": "text/html; charset=utf-8" },
    },
  );
}
