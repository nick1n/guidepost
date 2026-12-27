import { collectionKey } from "#lib/types/collection.ts";
import type { Metadata, ReleaseColumn, TemplateEntry, WorkbookRow } from "#lib/types/workbook.ts";
import { miniatureLayout } from "./template-layout.ts";

export type Draft = {
  id: string;
  row: WorkbookRow;
  options: { editionId: string; contentId?: string; releaseColumn?: ReleaseColumn; label?: string }[];
  hint: string;
  overlay?: boolean;
};

export type TemplateEdit =
  | { kind: "ownership"; owned: boolean; release?: ReleaseColumn }
  | { kind: "simulator"; owned: boolean | undefined; wished: boolean | undefined }
  | { kind: "material"; field: "owned" | "wished"; selection: string | false }
  | { kind: "copy-number"; copyNumber: number };

export type TemplateRow = { sheet: string; number: number; metadata: Metadata; edits: TemplateEdit[] };

function modelGroups(entries: readonly TemplateEntry[]) {
  const groups = new Map<string, TemplateEntry[]>();
  for (const entry of entries) {
    const key = collectionKey(entry.contentId, entry.sharedWith ?? entry.editionId);
    const group = groups.get(key);
    if (group) group.push(entry);
    else groups.set(key, [entry]);
  }
  return [...groups.values()];
}

function preferred(entries: readonly TemplateEntry[], field: "owned" | "wished") {
  const active = entries.filter((entry) => entry.state[field]);
  if (active.length) return active;
  if (field === "owned") {
    const supplied = entries.filter((entry) => entry.supplied);
    if (supplied.length) return supplied;
    const wished = entries.filter((entry) => entry.state.wished);
    if (wished.length) return wished;
  }
  return entries.filter((entry) => !entry.sharedWith).slice(0, 1);
}

/** Plan edition-specific edits after the workbook adapter has interpreted the cells. */
export function planTemplateImport(rows: readonly TemplateRow[]) {
  const drafts: Draft[] = [];
  const restored = new Set<string>();
  for (const { sheet, number, metadata, edits } of rows) {
    const { entries, name } = metadata;
    const add = (
      entry: TemplateEntry,
      fields: Pick<WorkbookRow, "owned" | "wished" | "missing" | "copyNumber">,
      options: Draft["options"] = [],
      hint = "",
      overlay = true,
    ) => {
      drafts.push({
        id: JSON.stringify([sheet, number, drafts.length]),
        row: {
          sheet: "Guidepost collection",
          sourceSheet: sheet,
          row: number,
          name,
          contentId: entry.contentId,
          editionId: entry.editionId,
          ...fields,
        },
        options,
        hint,
        ...(overlay ? { overlay: true } : {}),
      });
    };

    for (const entry of entries) {
      const key = JSON.stringify([entry.contentId, entry.editionId]);
      if (!Object.keys(entry.state).length || restored.has(key)) continue;
      add(entry, { owned: false, wished: false, missing: false, ...entry.state }, [], "", false);
      restored.add(key);
    }

    function setOwned(targets: readonly TemplateEntry[], owned: boolean) {
      for (const group of modelGroups(targets))
        for (const entry of owned ? preferred(group, "owned") : group)
          add(entry, {
            owned: owned && (!entry.supplied || entry.state.owned === true),
            missing: !owned && entry.supplied === true,
            ...(owned ? { wished: false } : {}),
          });
    }

    for (const edit of edits) {
      switch (edit.kind) {
        case "ownership": {
          let targets = entries;
          if (edit.release) targets = entries.filter((entry) => entry.column === edit.release);
          else if (edit.owned) targets = modelGroups(entries)[0] ?? [];
          setOwned(targets, edit.owned);
          break;
        }
        case "simulator": {
          const [entry] = entries;
          const { owned, wished = owned ? false : undefined } = edit;
          if (entry && (owned !== undefined || wished !== undefined))
            add(entry, {
              ...(owned === undefined ? {} : { owned }),
              ...(owned ? { missing: false } : {}),
              ...(wished === undefined ? {} : { wished }),
            });
          break;
        }
        case "material": {
          const { field, selection } = edit;
          if (selection === false) {
            if (field === "owned") setOwned(entries, false);
            else for (const entry of entries) add(entry, { wished: false });
            break;
          }
          const token = selection.toLowerCase();
          const matches = entries.filter((entry) => entry.material.toLowerCase() === token || entry.label.toLowerCase() === token);
          const candidates = matches.length ? matches : entries;
          const groups = modelGroups(candidates);
          if (groups.length === 1) {
            if (field === "owned") setOwned(candidates, true);
            else for (const entry of preferred(candidates, field)) add(entry, { wished: true });
          } else if (groups.length) {
            const choices = groups.flatMap((group) => preferred(group, field).slice(0, 1));
            add(
              choices[0],
              field === "owned" ? { owned: true, wished: false, missing: false } : { wished: true },
              choices.map((entry) => ({ contentId: entry.contentId, editionId: entry.editionId, label: entry.label })),
              selection,
            );
          }
          break;
        }
        case "copy-number": {
          const numbered = entries.find((entry) => entry.column === miniatureLayout.numberedRelease) ?? entries[0];
          if (!numbered) break;
          const group = modelGroups(entries).find((group) => group.includes(numbered))!;
          const copies = group.filter((entry) => entry.state.copyNumber !== undefined);
          const candidates = copies.length ? copies : preferred(group, "owned");
          add(
            candidates[0],
            { copyNumber: edit.copyNumber },
            candidates.length > 1
              ? candidates.map((entry) => ({
                  contentId: entry.contentId,
                  editionId: entry.editionId,
                  label: `${entry.label}${entry.sharedWith ? " (Included)" : ""}`,
                }))
              : [],
          );
          break;
        }
      }
    }
  }
  return drafts;
}
