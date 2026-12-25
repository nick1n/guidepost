<script lang="ts">
  import MenuRow from "#lib/components/ui/MenuRow.svelte";
  import FilePicker from "#lib/components/ui/FilePicker.svelte";
  import { onDestroy } from "svelte";
  import { Effect, Fiber, Result } from "effect";
  import { getCollection } from "../state/collection.svelte.ts";
  import { getActions } from "#lib/app/actions.ts";
  import { TransferError } from "../state/collection-transfer.ts";
  import type { CollectionError } from "../state/collection-errors.ts";
  import { parseCollectionKey, type CollectionPatch, type EntryState } from "#lib/types/collection.ts";
  import { reviewEditions } from "#lib/catalog-view.ts";
  import type { WorkbookRow } from "#lib/types/workbook.ts";
  import type { Draft } from "./file.ts";
  import Select from "#lib/components/ui/Select.svelte";
  import Button from "#lib/components/ui/Button.svelte";

  let { showButtons, reviewing, onreview, onclose }: { showButtons: boolean; reviewing: boolean; onreview: Noop; onclose: Noop } = $props();
  const collection = getCollection();
  const ready = $derived(collection.hasCatalog && collection.canWrite);
  const actions = getActions();
  const id = $props.id();
  let filePicker: FilePicker;
  let busy = $state(false);
  let error = $state("");
  let errorInReview = $state(false);
  let status = $state("");
  let exporting = $state(false);
  let downloaded = $state(false);
  let review = $state.raw<{ generation: number; drafts: Draft[] }>();
  const reviewExpired = $derived(review !== undefined && review.generation !== collection.sessionGeneration);
  const drafts = $derived(reviewExpired ? [] : (review?.drafts ?? []));
  const importStatus = $derived.by(() => {
    if (reviewExpired) return "Workbook review expired";
    if (busy && !exporting) return status;
    if (status.startsWith("Imported ")) return status;
    return drafts.length ? "Review selected workbook" : "";
  });
  const exportStatus = $derived.by(() => {
    if (exporting) return "Creating workbook…";
    return downloaded ? "Workbook downloaded." : "";
  });
  let selected = $state<Record<string, string>>({});
  let adapter = $state.raw<typeof import("./file.ts")>();
  const rows = $derived(reviewExpired ? undefined : adapter?.resolveDrafts(drafts, selected));
  let validated = $state.raw<{ rows: WorkbookRow[]; patch: CollectionPatch }>();
  const patch = $derived(validated?.rows === rows ? validated?.patch : undefined);
  const count = $derived(Object.keys(patch ?? {}).length);
  const choices = $derived(drafts.filter((draft) => draft.options.length));
  let current = Effect.void;
  let active: Fiber.Fiber<void, TransferError | CollectionError> | undefined;

  const loadAdapter = Effect.tryPromise({
    try: () => import("./file.ts"),
    catch: () =>
      new TransferError({ operation: "import", reason: "invalid-data", message: "Workbook tools could not be loaded. Please try again." }),
  });

  onDestroy(() => {
    if (active) Effect.runFork(Fiber.interrupt(active));
  });

  function run(effect: Effect.Effect<void, TransferError | CollectionError>, success: string | false = false) {
    busy = true;
    error = "";
    active = actions.run(
      collection.forSession(effect).pipe(
        Effect.tapError((failure) =>
          Effect.sync(() => {
            error = failure.message;
            errorInReview = !exporting;
          }),
        ),
        Effect.ensuring(
          Effect.sync(() => {
            busy = false;
            exporting = false;
          }),
        ),
      ),
      { success },
    );
  }

  function clearReview() {
    review = undefined;
    selected = {};
    validated = undefined;
  }

  function cancel() {
    clearReview();
    error = "";
    status = "";
    onclose();
  }

  function chooseFile() {
    filePicker.choose();
  }

  function importFile() {
    if (drafts.length || reviewExpired) onreview();
    else chooseFile();
  }

  function selectFile(file: File) {
    if (busy) return;
    clearReview();
    const generation = collection.sessionGeneration;
    review = { generation, drafts: [] };
    status = "Reading workbook…";
    onreview();
    current = collection.forSession(Effect.void);
    run(
      Effect.gen(function* () {
        adapter = yield* collection.forSession(loadAdapter);
        const result = yield* collection.forSession(adapter.readWorkbook(file));
        yield* current;
        review = { generation, drafts: result };
        status = result.length
          ? "Review the workbook before importing."
          : "No collection values were found. Blank and unchecked cells are left unchanged.";
        if (!result.some((draft) => draft.options.length)) yield* validatePreview();
      }),
    );
  }

  const validatePreview = Effect.fn("WorkbookControls.preview")(function* () {
    yield* current;
    validated = undefined;
    const resolved = rows;
    if (!adapter || !resolved) return;
    const result = yield* collection.previewWorkbook(resolved, adapter.mapping);
    yield* current;
    validated = { rows: resolved, patch: result };
  });

  function selectEdition(draftId: string, selection: string) {
    selected[draftId] = selection;
    run(validatePreview());
  }

  function optionLabel(draft: Draft, editionId: string) {
    const source = adapter?.workbookSource(draft.row);
    const target = [source?.primary, ...Object.values(source?.releaseEditions ?? {}).flat()].find(
      (target) => target?.editionId === editionId,
    );
    const item = target && collection.catalog.byId.get(target.contentId);
    const label = item?.editions?.find((edition) => edition.id === editionId)?.label ?? editionId;
    return label;
  }

  function entryLabel(key: string) {
    const parsed = parseCollectionKey(key);
    if (Result.isFailure(parsed)) return key;
    const [contentId, editionId] = parsed.success;
    const item = collection.catalog.byId.get(contentId);
    const edition = item && reviewEditions(item).find((edition) => edition.id === editionId);
    return `${item?.name ?? contentId} (${edition?.label ?? editionId})`;
  }

  function changes(entry: EntryState) {
    const fields = [];
    if (entry.owned !== undefined) fields.push(entry.owned ? "owned" : "not owned");
    if (entry.wished !== undefined) fields.push(entry.wished ? "wanted" : "not wanted");
    if (entry.missing !== undefined) fields.push(entry.missing ? "missing" : "present");
    if (entry.copyNumber !== undefined) fields.push(`copy number ${entry.copyNumber}`);
    return fields.join(", ");
  }

  function confirmImport() {
    if (!validated || validated.rows !== rows || !adapter || !count || busy) return;
    const imported = validated.rows;
    const mapping = adapter.mapping;
    collection.flushPendingEdits();
    run(
      Effect.gen(function* () {
        yield* current;
        yield* collection.importWorkbook(imported, mapping);
        status = `Imported ${count} editions.`;
        clearReview();
        onclose();
      }),
      `Imported ${count} editions from the workbook.`,
    );
  }

  function exportFile() {
    if (busy) return;
    const session = collection.forSession(Effect.void);
    downloaded = false;
    // The existing button subtitle reserves the space for progress and completion feedback.
    exporting = true;
    collection.flushPendingEdits();
    run(
      Effect.gen(function* () {
        const tools = yield* collection.forSession(loadAdapter);
        const exported = yield* collection.exportWorkbook();
        const bytes = yield* collection.forSession(tools.writeWorkbook(exported, collection.catalog.entries));
        yield* session;
        yield* tools.downloadWorkbook(bytes);
        downloaded = true;
      }),
      "Collection workbook downloaded.",
    );
  }
</script>

<FilePicker bind:this={filePicker} accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onselect={selectFile} />
{#if showButtons}
  <div class="menu-group">
    <MenuRow
      label="Import workbook"
      subtitle="Merge a collection .xlsx file"
      icon="i-material-symbols:upload-file-outline"
      status={importStatus}
      onclick={importFile}
      disabled={busy || !ready}
      aria-busy={busy && !exporting}
      aria-describedby={importStatus ? `${id}-import-status` : undefined}
    />
    <MenuRow
      label="Export workbook"
      subtitle="Download your collection as .xlsx"
      icon="i-material-symbols:download"
      status={exportStatus}
      onclick={exportFile}
      disabled={busy || !ready}
      aria-busy={exporting}
      aria-describedby={exportStatus ? `${id}-export-status` : undefined}
    />
  </div>
  <span id={`${id}-import-status`} class="visually-hidden" role="status">{importStatus}</span>
  <span id={`${id}-export-status`} class="visually-hidden" role="status">{exportStatus}</span>
  {#if !ready}<p>Load or refresh your collection to use workbook transfers.</p>{/if}
  {#if error && !errorInReview}<p class="error" role="alert">{error}</p>{/if}
{/if}
{#if reviewing}
  <section aria-label="Review workbook import">
    {#if reviewExpired}
      <p class="error" role="alert">Your collection changed. Choose the workbook again before importing.</p>
    {:else}
      <p role="status">{error && errorInReview ? "" : status}</p>
      {#if error && errorInReview}<p class="error" role="alert">{error}</p>{/if}
    {/if}
    {#if drafts.length}
      <p>Import merges the listed fields. Other collection entries stay unchanged.</p>
      {#if choices.length}<p>Select an edition for each ambiguous release.</p>{/if}
      {#each choices as draft (draft.id)}
        <label for={`${id}-${encodeURIComponent(draft.id)}`}>
          {draft.row.name}, {draft.row.wished ? "wanted" : draft.row.owned ? "owned" : "copy number"}
          {#if draft.hint}<small>Workbook value: {draft.hint}</small>{/if}
        </label>
        <Select
          id={`${id}-${encodeURIComponent(draft.id)}`}
          value={selected[draft.id] ?? ""}
          onchange={(event) => selectEdition(draft.id, event.currentTarget.value)}
          disabled={busy}
        >
          <option value="">Select an edition</option>
          {#each draft.options as option (JSON.stringify(option))}
            <option value={JSON.stringify(option)}>{option.label ?? optionLabel(draft, option.editionId)}</option>
          {/each}
        </Select>
      {/each}
      {#if patch}
        <details>
          <summary>{count} editions to import</summary>
          <ul>
            {#each Object.entries(patch) as [key, entry] (key)}
              <li>{entryLabel(key)}: {changes(entry)}</li>
            {/each}
          </ul>
        </details>
      {/if}
    {/if}
    <div class="actions">
      <Button onclick={cancel} disabled={busy}>Cancel</Button>
      {#if drafts.length}
        <Button variant="primary" onclick={confirmImport} disabled={busy || !rows || !count || !ready}>
          Import {count || "selected"} editions
        </Button>
      {:else}
        <Button variant="primary" onclick={chooseFile} disabled={busy || !ready}>Choose workbook</Button>
      {/if}
    </div>
  </section>
{/if}

<style>
  small,
  p {
    color: var(--muted-foreground);
    font-size: var(--text-sm);
  }
  p:empty {
    display: none;
  }
  p {
    margin-block-end: 0.75rem;
  }
  .error {
    color: var(--destructive);
  }
  section {
    display: grid;
    margin-block-end: 1rem;
    gap: 0.75rem;
  }
  section p {
    margin: 0;
  }
  label {
    font-size: var(--text-sm);
  }
  label small {
    display: block;
  }
  ul {
    padding-inline-start: 1.25rem;
    overflow-wrap: anywhere;
  }
  li {
    margin-block: 0.5rem;
    font-size: var(--text-sm);
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.75rem;
  }
</style>
