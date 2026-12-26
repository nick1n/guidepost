import { it, expect } from "vitest";
import type { EditionSelection } from "#lib/catalog-view.ts";
import { includedMessage, ownershipMessage } from "#lib/kdm/collection/messages.ts";

function selection(
  id: string,
  name: string,
  editionId = "original",
  label: EditionSelection["edition"]["label"] = "Original",
): EditionSelection {
  return {
    item: { id, name, tags: [], category: "content" },
    edition: { id: editionId, label, format: "physical" },
  };
}

it("names included editions marked present, missing, or restored", () => {
  const target = selection("model", "Model", "encore", "Encore");
  expect(includedMessage(target, true)).toBe("Model (Encore) marked as present.");
  expect(includedMessage(target, false)).toBe("Model (Encore) marked as missing.");
  expect(includedMessage(target, true, true)).toBe("Model (Encore) restored.");
  expect(includedMessage(target, false, true)).toBe("Model (Encore) marked as missing.");
});

it("empty ownership actions have no success message", () => {
  expect(ownershipMessage([], true)).toBe(false);
});

it("summarizes more than three unique editions and retains their names", () => {
  const core = selection("core", "Core");
  expect(
    ownershipMessage(
      [core, selection("king", "Dragon King"), selection("lion", "Lion Knight"), selection("sun", "Sunstalker"), core],
      false,
    ),
  ).toEqual({
    message: "4 editions marked as not owned.",
    details: ["Core (Original)", "Dragon King (Original)", "Lion Knight (Original)", "Sunstalker (Original)"],
  });
});

it("ownership messages deduplicate by item and edition identity rather than display names", () => {
  const first = selection("first", "Model");
  expect(ownershipMessage([first, { ...first }, selection("second", "Model"), selection("first", "Model", "encore", "Encore")], true)).toBe(
    "Model (Original); Model (Original); Model (Encore) marked as owned.",
  );
});
