// The picker follows definition order. The share format uses the explicit indices.
export const headerWatermarkDefinitions = {
  Swords: { shareIndex: 0, top: 1603, height: 203 },
  Fists: { shareIndex: 1, top: 1394, height: 205 },
  Shadows: { shareIndex: 2, top: 1808, height: 203 },
  Strain: { shareIndex: 3, top: 3630, height: 206 },
  Watcher: { shareIndex: 4, top: 3836, height: 205 },
} as const;

export type HeaderWatermark = keyof typeof headerWatermarkDefinitions;
export const headerWatermarks = Object.keys(headerWatermarkDefinitions) as HeaderWatermark[];

export const watermarksByShareIndex: HeaderWatermark[] = [];
for (const name of headerWatermarks) watermarksByShareIndex[headerWatermarkDefinitions[name].shareIndex] = name;
