import { icons as game } from "@iconify-json/game-icons";
import { icons as lucide } from "@iconify-json/lucide";
import { KD_ICONS } from "#lib/constants.ts";
import theme from "../../../app.css?raw";
import layout from "./showdown-preview.html?raw";

// Only ship the icons used by this standalone sheet.
export function symbols(set: typeof lucide, names: string[]) {
  return names
    .map((name) => {
      const icon = set.icons[name];
      const width = icon.width ?? set.width;
      const height = icon.height ?? set.height;
      return `<symbol id="i-${name}" viewBox="0 0 ${width} ${height}">${icon.body}</symbol>`;
    })
    .join("");
}

const controls = symbols(lucide, [
  "undo-2",
  "rotate-ccw-clock",
  "menu",
  "arrow-right",
  "arrow-left-right",
  "check",
  "minus",
  "plus",
  "chevron-down",
  "chevron-right",
  "sliders-horizontal",
  "maximize-2",
  "x",
  "book-open",
  "droplet",
  "lock-keyhole",
  "layout-grid",
]);
const equipment = symbols(game, [
  "dodge",
  "flying-flag",
  "sprint",
  "shield-reflect",
  "brain",
  "flame",
  "falling",
  "fist",
  "two-handed-sword",
  "hook-swords",
  "battle-axe",
  "pocket-bow",
  "broadsword",
  "plain-dagger",
  "rock",
  "headband-knot",
  "gloves",
  "leather-vest",
  "armored-pants",
  "leather-boot",
  "loincloth",
  "bandage-roll",
  "leaf-skeleton",
  "clover",
  "eyeball",
  "oily-spiral",
]);

const sigils = symbols(game, ["butterfly", "wolf-head", "ram-profile", "stag-head", "raven", "scarab-beetle"]);

// Lantern and Chorus use links relative to their original directories under static/kdm.
export function standalonePreview(demo: string) {
  const html = demo.replace("<head>", '<head><base href="../" />');
  return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8" } });
}

export function showdownPreview(design: "Folio" | "Sigil") {
  const vertical = design === "Sigil";
  const html = layout
    .replace("<!-- title -->", design)
    .replace(
      "<!-- assets -->",
      vertical
        ? '<link rel="stylesheet" href="../../sigil/sigil.css" /><script type="module" src="../../sigil/sigil.js"></script>'
        : '<script type="module">import { mount } from "../../folio/folio.js"; mount();</script>',
    )
    .replace("<!-- theme -->", () => `<style>${theme}</style>`)
    .replace("<!-- symbols -->", () => controls + equipment + (vertical ? sigils : ""))
    .replace("<!-- glyphs -->", () => JSON.stringify(KD_ICONS));
  return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8" } });
}
