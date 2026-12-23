/* Generated from src/lib/kdm/hunt/tracks/decks.schema.json. Do not edit. Run pnpm generate:types to regenerate. */

export interface TrackDecks {
  decks: {
    [k: string]: Deck;
  };
  $schema?: string;
}
export interface Deck {
  name: string;
  art: string;
  icon: "lantern" | "swords" | "eye";
  description: string;
}
