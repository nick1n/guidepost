export const watermarkSourceHeight = 205;

// Atlas rows in picker order. This order also assigns watermark bits in share links.
export const watermarkTop = {
  Fists: 1394,
  Shadows: 1806,
  Strain: 3630,
  Swords: 1601,
  Watcher: 3836,
} as const;

export type HeaderWatermark = keyof typeof watermarkTop;
export const headerWatermarks = Object.keys(watermarkTop) as HeaderWatermark[];
