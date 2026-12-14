// The picker follows definition order. The share format uses the explicit indices.
export const headerWatermarkDefinitions = {
  Ability: { label: "Swords", shareIndex: 0, top: 1603, height: 203 },
  "Fighting art": { label: "Fists", shareIndex: 1, top: 1394, height: 205 },
  Impairment: { label: "Shadows", shareIndex: 2, top: 1808, height: 203 },
  Strain: { label: "Strain", shareIndex: 3, top: 3630, height: 206 },
  Watcher: { label: "Watcher", shareIndex: 4, top: 3836, height: 205 },
} as const;

export type HeaderWatermark = keyof typeof headerWatermarkDefinitions;
export const headerWatermarks = Object.keys(headerWatermarkDefinitions) as HeaderWatermark[];
export const headerWatermarkLabels = Object.fromEntries(
  headerWatermarks.map((name) => [name, headerWatermarkDefinitions[name].label]),
) as Record<HeaderWatermark, string>;

export const watermarksByShareIndex: HeaderWatermark[] = [];
for (const name of headerWatermarks) watermarksByShareIndex[headerWatermarkDefinitions[name].shareIndex] = name;
