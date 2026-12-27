import { sheets, simulatorSheet } from "#lib/types/workbook.ts";

export const miniatureLayout = {
  kind: "miniatures",
  firstProductRow: 2,
  name: "B",
  owned: "A",
  material: "H",
  ownedMaterials: "I",
  wishedMaterials: "J",
  copyNumber: "K",
  runSize: "L",
  numberedRelease: "M",
} as const;

export const simulatorLayout = {
  kind: "simulator",
  firstProductRow: 2,
  name: "B",
  owned: "A",
  wished: "C",
} as const;

export const accessoryLayout = { kind: "accessory", firstProductRow: 3, name: "C", owned: "B" } as const;

export function templateLayout(sheet: string) {
  if (sheet === sheets[0]) return miniatureLayout;
  if (sheet === simulatorSheet) return simulatorLayout;
  return accessoryLayout;
}
