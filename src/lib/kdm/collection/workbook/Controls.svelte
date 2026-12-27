<script lang="ts">
  import Accordion from "#lib/components/ui/Accordion.svelte";
  import MenuRow from "#lib/components/ui/MenuRow.svelte";
  import FilePicker from "#lib/components/ui/FilePicker.svelte";
  import { onDestroy } from "svelte";
  import { Effect, Fiber, Result } from "effect";
  import { getCollection, type PreparedWorkbook } from "../state/collection.svelte.ts";
  import { getActions } from "#lib/app/actions.ts";
  import { TransferError } from "../state/collection-transfer.ts";
  import type { CollectionError } from "../state/collection-errors.ts";
  import { parseCollectionKey, type EntryState } from "#lib/types/collection.ts";
  import { reviewEditions } from "#lib/catalog-view.ts";
  import { formatCount } from "#lib/helpers.ts";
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
  let importError = $state("");
  let exportError = $state("");
  let status = $state("");
  let exporting = $state(false);
  let downloaded = $state(false);
  let review = $state.raw<{ generation: number; drafts: Draft[]; warnings: string[]; prepared?: PreparedWorkbook }>();
  const reviewExpired = $derived(review !== undefined && review.generation !== collection.sessionGeneration);
  const drafts = $derived(reviewExpired ? [] : (review?.drafts ?? []));
  const importStatus = $derived.by(() => {
    if (reviewExpired) return "Spreadsheet review expired";
    if (busy && !exporting) return status;
    if (status.startsWith("Imported ")) return status;
    return drafts.length ? "Review selected spreadsheet" : "";
  });
  const exportStatus = $derived.by(() => {
    if (exporting) return "Creating spreadsheet…";
    if (exportError) return "Export failed. Check the log.";
    return downloaded ? "Spreadsheet downloaded." : "";
  });
  let selected = $state<Record<string, string>>({});
  let adapter = $state.raw<typeof import("./file.ts")>();
  const preview = $derived(reviewing && !reviewExpired ? review?.prepared?.preview() : undefined);
  const patch = $derived(preview?.patch);
  const count = $derived(Object.keys(patch ?? {}).length);
  const warnings = $derived(review && !reviewExpired ? [...review.warnings, ...(review.prepared?.warnings ?? [])] : []);
  const editionCount = $derived(formatCount(count, "edition"));
  const choices = $derived(drafts.filter((draft) => draft.options.length));
  const nothingToImport = $derived(!drafts.length || (patch !== undefined && !count && !choices.length));
  let active: Fiber.Fiber<void, TransferError | CollectionError> | undefined;

  function loadAdapter(operation: "import" | "export") {
    return Effect.tryPromise({
      try: () => import("./file.ts"),
      catch: () =>
        operation === "export"
          ? TransferError.creationFailed("Spreadsheet tools failed to load")
          : new TransferError({ operation, reason: "invalid-data", message: "Couldn't load the spreadsheet tools. Please try again." }),
    });
  }

  onDestroy(() => {
    if (active) Effect.runFork(Fiber.interrupt(active));
  });

  function run(effect: Effect.Effect<void, TransferError | CollectionError>, success: string | false = false) {
    busy = true;
    if (exporting) exportError = "";
    else importError = "";
    active = actions.run(
      collection.forSession(effect).pipe(
        Effect.tapError((failure) =>
          Effect.sync(() => {
            if (exporting) exportError = failure.message;
            else importError = failure.message;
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
  }

  function cancel() {
    clearReview();
    importError = "";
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
    review = { generation, drafts: [], warnings: [] };
    status = "Reading spreadsheet…";
    onreview();
    run(
      Effect.gen(function* () {
        adapter = yield* collection.forSession(loadAdapter("import"));
        const result = yield* collection.forSession(adapter.readWorkbook(file));
        review = { generation, ...result };
        status = result.drafts.length
          ? "Review the spreadsheet before importing."
          : "No collection values were found. Blank and unchecked cells are left unchanged.";
        if (!result.drafts.some((draft) => draft.options.length)) yield* prepareReview();
      }),
    );
  }

  const prepareReview = Effect.fn("WorkbookControls.prepare")(function* () {
    if (!review || reviewExpired || !adapter) return;
    const { generation, drafts, warnings } = review;
    review = { generation, drafts, warnings };
    const rows = adapter.resolveDrafts(drafts, selected);
    if (!rows?.length) return;
    const prepared = yield* collection.prepareWorkbook(rows, adapter.mapping);
    review = { generation, drafts, warnings, prepared };
  });

  function selectEdition(draftId: string, selection: string) {
    selected[draftId] = selection;
    run(prepareReview());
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
    const reviewed = preview;
    if (!reviewed || !count || busy || !ready) return;
    const message = `Imported ${editionCount}`;
    collection.flushPendingEdits();
    run(
      Effect.gen(function* () {
        yield* reviewed.commit;
        status = `${message}.`;
        clearReview();
        onclose();
      }),
      `${message} from the spreadsheet.`,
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
        const tools = yield* collection.forSession(loadAdapter("export"));
        const exported = yield* collection.exportWorkbook();
        const bytes = yield* collection.forSession(tools.writeWorkbook(exported, collection.catalog.entries));
        yield* session;
        yield* tools.downloadWorkbook(bytes);
        downloaded = true;
      }),
      "Collection spreadsheet downloaded.",
    );
  }
</script>

<FilePicker bind:this={filePicker} accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onselect={selectFile} />
{#if showButtons}
  <div class="menu-group">
    <MenuRow
      label="Import spreadsheet"
      subtitle="Merge a collection .xlsx file"
      icon="i-material-symbols:upload-file-outline"
      status={importStatus}
      onclick={importFile}
      disabled={busy || !ready}
      aria-busy={busy && !exporting}
      aria-describedby={importStatus ? `${id}-import-status` : undefined}
    />
    <MenuRow
      label="Export spreadsheet"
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
  <span id={`${id}-export-status`} class="visually-hidden" role="status">{exportError || exportStatus}</span>
{/if}
{#if reviewing}
  <section aria-label="Review spreadsheet import">
    {#if reviewExpired}
      <p class="error" role="alert">Your collection changed. Choose the spreadsheet again before importing.</p>
    {:else if importError}
      <p class="error" role="alert">{importError}</p>
    {:else}
      <p role="status">
        {warnings.length && nothingToImport ? "No collection changes to import." : status}
        {#if warnings.length}<span class="visually-hidden">{formatCount(warnings.length, "warning")}</span>{/if}
      </p>
    {/if}
    {#if warnings.length}
      <Accordion title={formatCount(warnings.length, "warning")} open={warnings.length <= 3}>
        <ul>
          {#each warnings as warning, index (index)}
            <li>{warning}</li>
          {/each}
        </ul>
      </Accordion>
    {/if}
    {#if !nothingToImport}
      <p>Import merges the listed fields. Other collection entries stay unchanged.</p>
      {#if choices.length}<p>Select an edition for each ambiguous release.</p>{/if}
      {#each choices as draft (draft.id)}
        <label for={`${id}-${encodeURIComponent(draft.id)}`}>
          {draft.row.name}, {draft.row.wished ? "wanted" : draft.row.owned ? "owned" : "copy number"}
          {#if draft.hint}<small>Spreadsheet value: {draft.hint}</small>{/if}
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
      {#if patch && count}
        <Accordion title="{editionCount} to import">
          <ul>
            {#each Object.entries(patch) as [key, entry] (key)}
              <li>{entryLabel(key)}: {changes(entry)}</li>
            {/each}
          </ul>
        </Accordion>
      {/if}
    {/if}
    <div class="actions">
      <Button onclick={cancel} disabled={busy}>Cancel</Button>
      {#if !nothingToImport}
        <Button variant="primary" onclick={confirmImport} disabled={busy || !count || !ready}>
          Import {count ? editionCount : "selected editions"}
        </Button>
      {:else}
        <Button variant="primary" onclick={chooseFile} disabled={busy || !ready}>Choose spreadsheet</Button>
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
  .error {
    color: var(--destructive);
  }
  section {
    display: grid;
    margin-block-end: 1rem;
    gap: 0.75rem;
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
