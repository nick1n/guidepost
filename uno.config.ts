import { readFileSync } from "node:fs";
import { defineConfig, presetIcons } from "unocss";
import { sectionIcons } from "#lib/kdm/ui/sections/sections.ts";
import { statusIcons, statuses } from "#lib/kdm/ui/status/statuses.ts";
import type { KingdomDeathMonsterSchema } from "#lib/types/gen/kdm-gameplay.d.ts";
import { gameplayIconClass } from "#lib/kdm/gameplay-icon.ts";

const corePath = "static/kdm/data/core.json";
const core: KingdomDeathMonsterSchema = JSON.parse(readFileSync(new URL(`./${corePath}`, import.meta.url), "utf8"));

const statusIconSafelist = [
  ...new Set(
    Object.values(statuses)
      .flatMap((info) => [info.icon, info.activeIcon, info.flagIcon])
      .filter((icon) => icon !== undefined),
  ),
];

export default defineConfig({
  configDeps: [corePath],
  safelist: [
    ...Object.values(statusIcons),
    ...statusIconSafelist,
    ...Object.values(sectionIcons),
    ...Object.values(core.innovation ?? {})
      .map(({ icon }) => gameplayIconClass(icon))
      .filter((className) => className !== undefined),
    "i-material-symbols:play-circle-outline",
    "i-material-symbols:inventory-2-outline-sharp",
    "i-material-symbols:drive-file-rename-outline-sharp",
    "i-material-symbols:route-outline-sharp",
    "i-material-symbols:playing-cards-outline-sharp",
    "i-material-symbols:cards-stack-outline-sharp",
    "i-material-symbols:sheets-outline",
    "i-material-symbols:3d-outline-sharp",
    "i-material-symbols:print-outline",
    "i-material-symbols:readiness-score-outline",
    "i-lucide:github",
    "i-lucide:gamepad-2",
    "i-lucide:arrow-down-a-z",
    "i-lucide:arrow-down-z-a",
    "i-lucide:calendar-arrow-down",
    "i-lucide:calendar-arrow-up",
    "i-lucide:calendar-clock",
    "i-material-symbols:favorite-outline",
    "i-material-symbols:warning-outline",
    "i-material-symbols:error-outline",
    "i-material-symbols:check-circle-outline",
    "i-material-symbols:info-outline",
    "i-material-symbols:swap-horiz",
    "i-material-symbols:inventory-2-outline",
    "i-material-symbols:delete-outline",
    "i-material-symbols:fullscreen",
    "i-material-symbols:fullscreen-exit",
    "i-material-symbols:playing-cards-outline",
    "i-material-symbols:unfold-less-double",
    "i-material-symbols:unfold-more-double",
    "i-material-symbols:close",
    "i-material-symbols:link-off",
    "i-material-symbols:arrow-outward",
    "i-material-symbols:do-not-disturb-on",
    "i-material-symbols:account-circle-outline",
    "i-material-symbols:settings-outline",
    "i-material-symbols:upload-file-outline",
    "i-material-symbols:download",
  ],
  presets: [
    presetIcons({
      extraProperties: {
        display: "inline-block",
        width: "var(--size-icon, 1em)",
        height: "var(--size-icon, 1em)",
      },
    }),
  ],
});
