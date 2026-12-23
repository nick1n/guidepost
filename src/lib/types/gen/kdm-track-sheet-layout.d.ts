/* Generated from src/lib/kdm/hunt/tracks/export/sheet-layout.schema.json. Do not edit. Run pnpm generate:types to regenerate. */

export type PackId = 1 | 2 | 3 | 4 | 5;
export type Track = "path" | "trail" | "unknown";

export interface TrackSheetLayout {
  $schema?: string;
  eventGrid: {
    /**
     * @minItems 5
     * @maxItems 5
     */
    columns: number[];
    firstY: number;
    step: number;
    rowsPerPage: number;
    /**
     * Card IDs in printed checkbox order for rows with nonstandard boxes.
     */
    rows: {
      /**
       * @minItems 1
       * @maxItems 6
       */
      [k: string]: string[];
    };
    columnOverrides: {
      [k: string]: {
        [k: string]: number;
      };
    };
  };
  row18: {
    x: number;
    step: number;
  };
  packs: {
    /**
     * @minItems 5
     * @maxItems 5
     */
    columns: {
      pack: PackId;
      x: number;
      step?: number;
    }[];
    headingInset: number;
    headingGap: number;
    rightEdge: number;
    firstY: number;
    rowStep: number;
    labelGap: number;
    variantLabels: {
      [k: string]: string;
    };
  };
  decks: {
    /**
     * @minItems 3
     * @maxItems 3
     */
    columns: {
      track: Track;
      x: number;
    }[];
    firstY: number;
    rowStep: number;
    labelWidth: number;
  };
  fields: {
    settlement: {
      x: number;
      y: number;
      width: number;
      size: number;
    };
    exhalation: {
      offsetX: number;
      width: number;
    };
    manStealers: EventField;
    survivor: EventField;
    disorder: EventField;
    gear: EventField;
    firstPageNotes: EventNotes;
    resources: EventField;
    promos: {
      x: number;
      y: number;
      step: number;
      width: number;
      size: number;
    };
    secondPageNotes: {
      x: number;
      y: number;
      step: number;
      width: number;
      size: number;
      count: number;
    };
    remainingNotes: EventNotes;
  };
}
export interface EventField {
  x: number;
  row: number;
  width: number;
}
export interface EventNotes {
  x: number;
  width: number;
  /**
   * @minItems 1
   */
  rows: number[];
}
