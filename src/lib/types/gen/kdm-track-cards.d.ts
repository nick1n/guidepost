/* Generated from src/lib/kdm/hunt/tracks/cards.schema.json. Do not edit. Run pnpm generate:types to regenerate. */

export type Track = "path" | "trail" | "unknown";
export type PackId = 1 | 2 | 3 | 4 | 5;

export interface TrackCards {
  $schema?: string;
  cards: Card[];
}
export interface Card {
  id: string;
  title: string;
  track?: Track;
  pack: 0 | PackId;
  expansion?: string;
  role?: "secret" | "consequence" | "promo";
  /**
   * Override the standard Hunt or Tracks artwork path.
   */
  image?: string;
  /**
   * When an outcome is available, the card requires one.
   */
  mandatory?: boolean;
  archive?: boolean;
  record?: {
    label: string;
    text?: boolean;
    replace?: boolean;
    required?: boolean;
  };
  targets?: string[];
  additions?: string[];
  followUps?: string[];
  /**
   * All listed content options must be enabled.
   *
   * @minItems 1
   */
  requires?: string[];
}
