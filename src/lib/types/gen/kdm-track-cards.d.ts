/* Generated from src/lib/kdm/hunt/tracks/cards.schema.json. Do not edit. Run pnpm generate:types to regenerate. */

export interface TrackCards {
  $schema?: string;
  cards: Card[];
}
export interface Card {
  id: string;
  title: string;
  track?: "path" | "trail" | "unknown";
  pack: 0 | 1 | 2 | 3 | 4 | 5;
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
