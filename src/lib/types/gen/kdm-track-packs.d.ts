/* Generated from src/lib/kdm/tracks/data/packs.schema.json. Do not edit. Run pnpm generate:types to regenerate. */

export type PackId = 1 | 2 | 3 | 4 | 5;

export interface TrackPacks {
  $schema?: string;
  /**
   * @minItems 5
   * @maxItems 5
   */
  packs: Pack[];
  pillars: ContentOption[];
  promos: ContentOption[];
}
export interface Pack {
  id: PackId;
  title: string;
  help: string;
}
export interface ContentOption {
  id: string;
  label?: string;
  /**
   * @minItems 1
   */
  items: string[];
  key: "extras" | "promos";
  card?: string;
}
