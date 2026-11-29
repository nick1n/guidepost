<script lang="ts">
  import { resolve } from "$app/paths";
  import { getActions } from "#lib/app/actions.ts";
  import { getSiteMenu } from "#lib/app/menu/site-menu.svelte.ts";
  import BackToTop from "#lib/components/BackToTop.svelte";
  import KdCheckbox from "#lib/components/KdCheckbox.svelte";
  import Markdown from "#lib/components/Markdown.svelte";
  import Modal from "#lib/components/Modal.svelte";
  import Select from "#lib/components/Select.svelte";
  import { Effect, Fiber } from "effect";
  import { onMount } from "svelte";
  import { on } from "svelte/events";
  import { useCardAssets } from "./card-assets";
  import BackgroundImageEditor from "./BackgroundImageEditor.svelte";
  import { createBackgroundEditor } from "./background-editor.svelte.ts";
  import { createCardPng, downloadCardPng } from "./card-download";
  import type { CardSnapshot } from "./card-snapshot";
  import { downloadEditableCard, readEditableCard } from "./editable-card";
  import { createEditorStore } from "./editor-store.svelte.ts";
  import {
    backgrounds,
    bodySizeForPreset,
    bodySizeSteps,
    bodyTypefaces,
    bodyTypography,
    cardDefaults,
    cardFilename,
    cardSize,
    cardTextLimits,
    cardTypes,
    drawCard,
    headerWatermarkLabels,
    headerWatermarks,
    ribbonOptions,
    type Card,
    type CardType,
  } from "./card";
  import { templateOptions, type TemplateId } from "./templates";

  const types = Object.keys(cardTypes) as CardType[];
  const typographyFields = ["bodySize", "letterSpacing", "lineHeight", "bodyOffset", "horizontalOffset", "paragraphGap"] as const;
  const actions = getActions();
  const menu = getSiteMenu();
  const draft = createEditorStore(actions, (): void => {
    backgroundEditor.remove();
  });
  let card = $derived(draft.card);
  let watermarkMenu: HTMLDetailsElement;
  const watermarkSummary = $derived.by(() => {
    const selected = card.headerWatermarks;
    if (selected.length === 0) return "None";
    return selected.length === 1 ? headerWatermarkLabels[selected[0]] : `${selected.length} selected`;
  });
  const presetSize = $derived(bodySizeForPreset(card));
  let preview = $state.raw<ReturnType<typeof drawCard>>();
  const activeSize = $derived(card.bodySizeStep === "Autofit" ? (preview ?? presetSize) : presetSize);
  let templateSelection = $derived(draft.template);
  let pendingTemplate: TemplateId | undefined;
  let templateConfirmation: Modal;
  let fileConfirmation: Modal;
  let recoveryConfirmation: Modal;
  let pendingRecovery = $state<"retry" | "reset">("retry");
  let cardFileInput: HTMLInputElement;
  let pendingCardFile: CardSnapshot | undefined;
  let readingCard = $state(false);
  let downloadingCard = $state(false);
  let fileError = $state("");
  let fileFiber: Fiber.Fiber<unknown, unknown> | undefined;
  let downloadFiber: Fiber.Fiber<unknown, unknown> | undefined;
  let canvas = $state<HTMLCanvasElement>();
  const hasCustomImage = $derived(card.background === "Custom" && !!card.backgroundImage);
  let artwork = $state<ImageBitmap>();
  let assetError = $state("");
  let exportError = $state("");
  const imageError = $derived(card.background === "Custom" && draft.imageError && !draft.restoringImage);
  const previewError = $derived(
    (draft.loadRecovery && draft.error) ||
      fileError ||
      draft.error ||
      assetError ||
      exportError ||
      (imageError ? "Could not restore the background image." : ""),
  );
  const previewWarning = $derived.by(() => {
    if (!draft.ready || !artwork || !preview) return "";
    if (preview.titleOverflow && preview.subtitleOverflow) return "Shorten the title and subtitle to fit the header at full size.";
    if (preview.titleOverflow) return "Shorten the title to fit the header at full size.";
    if (preview.subtitleOverflow) return "Shorten the subtitle to fit the header at full size.";
    if (preview.footerOverflow) return "Shorten the footer text to fit it on the card.";
    if (!preview.fits) return "Shorten the body content to fit it on the card.";
    if (preview.bodyOverlap) return "Increase the line height to keep the body text from overlapping.";
    if (preview.bodyClipped) return "Adjust the body typography to keep the body text inside the card.";
    return "";
  });
  let exporting = $state(false);
  let exportedPreview: { png?: Blob } = {};
  let exportFiber: Fiber.Fiber<unknown, unknown> | undefined;
  const backgroundEditor = createBackgroundEditor(
    () => card,
    () => preview?.backgroundHeight,
    actions,
    draft.clearRetainedImage,
  );

  onMount(() => {
    const unregisterCardFiles = menu.registerCardFiles({
      get ready() {
        return draft.ready;
      },
      get importing() {
        return readingCard;
      },
      get exporting() {
        return downloadingCard;
      },
      import: () => cardFileInput.click(),
      export: downloadCardFile,
    });
    draft.start();
    const fiber = actions.run(
      useCardAssets((image) => (artwork = image)).pipe(Effect.tapError((error) => Effect.sync(() => (assetError = error.message)))),
    );
    return () => {
      unregisterCardFiles();
      draft.dispose();
      backgroundEditor.remove();
      if (fileFiber) Effect.runFork(Fiber.interrupt(fileFiber));
      if (downloadFiber) Effect.runFork(Fiber.interrupt(downloadFiber));
      if (exportFiber) Effect.runFork(Fiber.interrupt(exportFiber));
      Effect.runFork(Fiber.interrupt(fiber));
    };
  });

  function onbeforeunload(event: BeforeUnloadEvent) {
    event.preventDefault();
    event.returnValue = "";
  }

  // Keep the browser's unload prompt active only while edits are waiting to save.
  $effect(() => {
    if (draft.saving) return on(window, "beforeunload", onbeforeunload);
  });

  function setType(type: CardType) {
    if (!card.subtitle.trim() || card.subtitle === card.type.toLowerCase()) {
      card.subtitle = type === "Custom" ? "" : type.toLowerCase();
    }
    const { headerTop, headerBottom, headerWatermarks } = cardTypes[type];
    Object.assign(card, { type, headerTop, headerBottom, headerWatermarks });
  }

  function setHeaderColor(field: "headerTop" | "headerBottom", value: string) {
    if (card[field] === value) return;
    card[field] = value;
    card.type = "Custom";
  }

  function setHeaderWatermark(watermark: (typeof headerWatermarks)[number], checked: boolean) {
    card.headerWatermarks = headerWatermarks.filter((option) => (option === watermark ? checked : card.headerWatermarks.includes(option)));
    card.type = "Custom";
  }

  function closeWatermarkMenuOutside(event: Event) {
    if (watermarkMenu?.open && !event.composedPath().includes(watermarkMenu)) watermarkMenu.open = false;
  }

  function onkeydown(event: KeyboardEvent) {
    if (event.key !== "Escape" || !watermarkMenu?.open || !event.composedPath().includes(watermarkMenu)) return;
    event.preventDefault();
    watermarkMenu.open = false;
    watermarkMenu.querySelector("summary")?.focus();
  }

  function typographyInput(field: "bodySize" | "lineHeight") {
    return field === "bodySize" ? activeSize.size : Number(activeSize.lineHeight.toFixed(4));
  }

  function setTypographyInput(field: "bodySize" | "lineHeight", input: HTMLInputElement, commit = false) {
    const entered = input.valueAsNumber;
    const { min, max } = bodyTypography[field];
    const valid = Number.isFinite(entered) && entered >= min && entered <= max;
    if ((!valid && !commit) || entered === typographyInput(field)) return;
    const value = Number.isFinite(entered) ? Math.max(min, Math.min(max, entered)) : cardDefaults[field];
    setMainTextSize("Custom");
    card[field] = value;
    if (commit) input.value = String(value);
  }

  function setMainTextSize(size: Card["bodySizeStep"]) {
    if (size === card.bodySizeStep) return;
    if (size === "Custom") {
      const { size: bodySize, lineHeight } = activeSize;
      if (card.bodySizeStep === "Autofit" && preview && preview.paragraphGap !== (card.paragraphGap ?? cardDefaults.paragraphGap)) {
        card.fittedParagraphGap = preview.paragraphGap;
      }
      Object.assign(card, { bodySize, lineHeight });
    } else if (card.bodySizeStep === "Custom") {
      card.bodySize = cardDefaults.bodySize;
      card.lineHeight = cardDefaults.lineHeight;
      delete card.fittedParagraphGap;
    }
    card.bodySizeStep = size;
  }

  function setTypographySpacing(field: Exclude<(typeof typographyFields)[number], "bodySize" | "lineHeight">, value: number | undefined) {
    if (field === "paragraphGap") delete card.fittedParagraphGap;
    card[field] = value;
  }

  function loadTemplate(event: Event) {
    const select = event.currentTarget as HTMLSelectElement;
    const option = templateOptions.find(({ id }) => id === select.value);
    if (!option) {
      draft.clearTemplateSelection();
      return;
    }

    pendingTemplate = option.id;
    if (!draft.hasEdits()) {
      applyTemplate();
    } else if (!templateConfirmation.show()) {
      closeTemplatePrompt();
    }
  }

  function applyTemplate(keepEdits = false) {
    if (!pendingTemplate) return;
    draft.applyTemplate(pendingTemplate, keepEdits);
    closeTemplatePrompt();
  }

  function closeTemplatePrompt() {
    pendingTemplate = undefined;
    templateSelection = draft.template;
    templateConfirmation.close();
  }

  function openCardFile(event: Event & { currentTarget: HTMLInputElement }) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file || readingCard) return;
    fileError = "";
    readingCard = true;
    fileFiber = actions.run(
      readEditableCard(file).pipe(
        Effect.tap((snapshot) =>
          Effect.sync(() => {
            menu.onclose();
            if (fileConfirmation.show()) pendingCardFile = snapshot;
          }),
        ),
        Effect.tapError((error) => Effect.sync(() => (fileError = error.message))),
        Effect.ensuring(Effect.sync(() => (readingCard = false))),
      ),
    );
  }

  function closeCardFilePrompt() {
    pendingCardFile = undefined;
    fileConfirmation.close();
  }

  function applyCardFile() {
    if (!pendingCardFile) return;
    draft.importSnapshot(pendingCardFile);
    closeCardFilePrompt();
  }

  function requestDraftRecovery() {
    const recovery = draft.loadRecovery;
    if (!recovery) return;
    if (recovery === "retry" && !draft.hasUnsavedStartupEdits()) {
      draft.start();
      return;
    }
    pendingRecovery = recovery;
    recoveryConfirmation.show();
  }

  function confirmDraftRecovery() {
    if (pendingRecovery === "reset") draft.resetUnreadable();
    else draft.start();
  }

  function downloadCardFile() {
    if (downloadingCard) return;
    fileError = "";
    downloadingCard = true;
    downloadFiber = actions.run(
      downloadEditableCard(draft.snapshot()).pipe(
        Effect.tapError((error) => Effect.sync(() => (fileError = error.message))),
        Effect.ensuring(Effect.sync(() => (downloadingCard = false))),
      ),
    );
  }

  function paint(element: HTMLCanvasElement) {
    canvas = element;
    const ctx = element.getContext("2d");
    preview = ctx && artwork ? drawCard(ctx, card, artwork) : undefined;
    exportedPreview = {};
  }

  function download() {
    if (!canvas || !artwork || exporting) return;
    const filename = cardFilename(card.title);
    // Each paint replaces the cache entry, so a save in flight only updates its own snapshot.
    const preview = exportedPreview;
    const png = preview.png ? Effect.succeed(preview.png) : createCardPng(canvas);
    exporting = true;
    exportError = "";
    exportFiber = actions.run(
      png.pipe(
        Effect.flatMap((blob) => {
          preview.png = blob;
          return downloadCardPng(blob, filename);
        }),
        Effect.tapError((error) => Effect.sync(() => (exportError = error.message))),
        Effect.ensuring(Effect.sync(() => (exporting = false))),
      ),
    );
  }
</script>

<svelte:head>
  <title>Reference Card Editor | Guidepost</title>
  <meta name="description" content="Make and download gear sized reference cards." />
</svelte:head>

<svelte:window onclick={closeWatermarkMenuOutside} onfocusin={closeWatermarkMenuOutside} {onkeydown} />

<main class="scrollbar-stable">
  <header>
    <h1>Reference Card Editor</h1>
    <button
      class="save-button"
      type="button"
      onclick={download}
      disabled={!draft.ready || !canvas || !artwork || exporting}
      aria-busy={exporting}
    >
      <span class="control-icon i-material-symbols:download" aria-hidden="true"></span>
      Save PNG
    </button>
  </header>
  <input type="file" accept=".json,application/json" bind:this={cardFileInput} onchange={openCardFile} hidden />

  <div class="workspace">
    <figure>
      <div role="img" aria-label={card.title.trim() ? `Preview of ${card.title}` : "Card preview"}>
        <canvas
          {@attach paint}
          {@attach (element) =>
            backgroundEditor.canAdjust ? on(element, "wheel", backgroundEditor.zoomBackground, { passive: false }) : undefined}
          class={[backgroundEditor.canAdjust && "adjust-background"]}
          onpointerdown={backgroundEditor.onpointerdown}
          onpointermove={backgroundEditor.onpointermove}
          onlostpointercapture={backgroundEditor.onlostpointercapture}
          width={cardSize}
          height={cardSize}
          aria-hidden="true"
        ></canvas>
      </div>
      <div class="visually-hidden">
        {#if card.subtitle}<p>{card.subtitle}</p>{/if}
        <Markdown text={card.content} />
        {#if card.footer.trim()}<p>{card.footer}</p>{/if}
      </div>
      <figcaption>
        <div class="preview-info">
          {#if hasCustomImage}
            <button
              class="secondary background-toggle"
              type="button"
              aria-pressed={backgroundEditor.adjusting}
              onclick={() => (backgroundEditor.adjusting = !backgroundEditor.adjusting)}
            >
              Adjust background
            </button>
          {/if}
          <span class="preview-size">{cardSize} x {cardSize} px</span>
        </div>
        <div class={["status", (previewError || previewWarning) && "status-warning"]}>
          <span role="status">
            {#if previewError || previewWarning}
              {previewError || previewWarning}
            {:else if !draft.ready || !artwork}
              Loading card editor…
            {:else if card.background === "Custom" && draft.restoringImage}
              Restoring background image…
            {:else if backgroundEditor.canAdjust}
              Drag to move the image. Scroll to zoom.
            {/if}
          </span>
          {#if draft.loadRecovery}
            <button type="button" class="secondary" onclick={requestDraftRecovery}>
              {draft.loadRecovery === "reset" ? "Reset card draft" : "Retry loading"}
            </button>
          {:else if draft.canRetry}<button type="button" class="secondary" aria-label="Retry draft save" onclick={draft.retry}>
              Retry
            </button>
          {:else if card.background === "Custom" && draft.imageError}
            <button
              type="button"
              class="secondary"
              disabled={draft.restoringImage}
              aria-label="Retry background image"
              onclick={draft.retryImage}
            >
              Retry
            </button>
          {/if}
        </div>
      </figcaption>
    </figure>

    <div class="controls" inert={!draft.ready}>
      <fieldset>
        <legend>Style</legend>
        <label>
          Apply template
          <Select variant="dark" bind:value={templateSelection} onchange={loadTemplate}>
            <option value="">Choose a template</option>
            {#each templateOptions as { id, label } (id)}
              <option value={id}>{label}</option>
            {/each}
          </Select>
        </label>
        <div class="header-style">
          <label>
            Card type
            <Select variant="dark" bind:value={() => card.type, setType}>
              {#each types as type (type)}
                <option value={type}>{type}</option>
              {/each}
            </Select>
          </label>
          <div class="watermark-field">
            <span id="watermark-label">Header watermarks</span>
            <details class="watermark-menu" bind:this={watermarkMenu}>
              <summary aria-labelledby="watermark-label watermark-value">
                <span id="watermark-value">{watermarkSummary}</span>
                <span class="watermark-chevron i-material-symbols:keyboard-arrow-down" aria-hidden="true"></span>
              </summary>
              <div class="watermark-options">
                {#each headerWatermarks as watermark (watermark)}
                  <label class="toggle">
                    <KdCheckbox
                      class="toggle-input"
                      bind:checked={() => card.headerWatermarks.includes(watermark), (checked) => setHeaderWatermark(watermark, checked)}
                    />
                    <span>{headerWatermarkLabels[watermark]}</span>
                  </label>
                {/each}
              </div>
            </details>
          </div>
          <label class="preset-field">
            Header top
            <input type="color" bind:value={() => card.headerTop, (value) => setHeaderColor("headerTop", value)} />
          </label>
          <label>
            Ribbon banner
            <Select variant="dark" bind:value={card.ribbon}>
              {#each ribbonOptions as { value, label } (value)}
                <option {value}>{label}</option>
              {/each}
            </Select>
          </label>
          <label class="preset-field last-field">
            Header bottom
            <input type="color" bind:value={() => card.headerBottom, (value) => setHeaderColor("headerBottom", value)} />
          </label>
          <label>
            Body background
            <Select variant="dark" bind:value={card.background}>
              {#each backgrounds as background (background)}
                <option value={background}>{background}</option>
              {/each}
            </Select>
          </label>
        </div>
        {#if card.background === "Custom"}
          <BackgroundImageEditor bind:bodyColor={card.bodyColor} bind:bodyTextColor={card.bodyTextColor} editor={backgroundEditor} />
        {/if}
        <details class="typography">
          <summary>Body typography <span class="typography-selection">{card.typeface}, {card.bodySizeStep}</span></summary>
          <div class="typography-fields">
            <label>
              Body typeface
              <Select variant="dark" bind:value={card.typeface}>
                {#each bodyTypefaces as typeface (typeface)}
                  <option value={typeface}>{typeface}</option>
                {/each}
              </Select>
            </label>
            <label>
              Text size preset
              <Select variant="dark" bind:value={() => card.bodySizeStep, setMainTextSize}>
                <option value="Autofit">Autofit</option>
                {#each bodySizeSteps as { label } (label)}
                  <option value={label}>{label}</option>
                {/each}
                <option value="Custom">Custom</option>
              </Select>
            </label>
            <label>
              Text alignment
              <Select variant="dark" bind:value={card.alignment}>
                <option value="balanced">Balanced</option>
                <option value="center">Centered</option>
                <option value="left">Left</option>
                <option value="pretty">Pretty</option>
              </Select>
            </label>
            {#each typographyFields as field (field)}
              {@const { label, min, max, step } = bodyTypography[field]}
              {@const isPresetField = field === "bodySize" || field === "lineHeight"}
              <label class={[isPresetField && "preset-field", field === "lineHeight" && "last-field"]}>
                {label} (px)
                {#if isPresetField}
                  <input
                    type="number"
                    {min}
                    {max}
                    step={field === "lineHeight" ? "any" : step}
                    value={typographyInput(field)}
                    oninput={(event) => setTypographyInput(field, event.currentTarget)}
                    onchange={(event) => setTypographyInput(field, event.currentTarget, true)}
                  />
                {:else}
                  <input
                    type="number"
                    {min}
                    {max}
                    step={field === "paragraphGap" ? "any" : step}
                    placeholder="Auto"
                    bind:value={
                      () => (field === "paragraphGap" ? (card.fittedParagraphGap ?? card.paragraphGap) : card[field]),
                      (value) => setTypographySpacing(field, value)
                    }
                  />
                {/if}
              </label>
            {/each}
          </div>
        </details>
      </fieldset>

      <fieldset>
        <legend>Text</legend>
        <label>
          Title
          <input type="text" bind:value={card.title} maxlength={cardTextLimits.title} />
        </label>
        <label>
          Subtitle
          <input type="text" bind:value={card.subtitle} maxlength={cardTextLimits.subtitle} />
        </label>
        <label>
          Body
          <textarea
            class="main-content"
            bind:value={card.content}
            rows="6"
            maxlength={cardTextLimits.content}
            aria-describedby="content-format"></textarea>
        </label>
        <p id="content-format">
          Separate paragraphs with a blank line. Put <code>---</code> on its own line for a divider. Use <code>**bold**</code>,
          <code>*italics*</code>, and names like <code>[activation]</code> for <a href={resolve("/test/font")}>KD icons</a>.
        </p>
        <label class="toggle">
          <KdCheckbox class="toggle-input" bind:checked={card.edgeRules} />
          <span>Add dividers above and below the content</span>
        </label>
        <label class="toggle">
          <KdCheckbox class="toggle-input" bind:checked={card.textOutline} />
          <span>Outline body text</span>
        </label>
        <label>
          Footer
          <textarea bind:value={card.footer} rows="2" maxlength={cardTextLimits.footer}></textarea>
        </label>
      </fieldset>
    </div>
  </div>
</main>

<BackToTop viewportThreshold={0.5} />

<Modal
  bind:this={templateConfirmation}
  title="Apply template?"
  description="This card has edits. You can keep those edits and fill only untouched fields, or replace the entire card."
  ondismiss={closeTemplatePrompt}
>
  {#snippet footer()}
    <div class="template-actions">
      <button class="secondary" type="button" onclick={closeTemplatePrompt}>Cancel</button>
      <button class="secondary" type="button" onclick={() => applyTemplate()}>Replace all fields</button>
      <button type="button" onclick={() => applyTemplate(true)}>Keep my edits</button>
    </div>
  {/snippet}
</Modal>

<Modal
  bind:this={recoveryConfirmation}
  title={pendingRecovery === "reset" ? "Reset card draft?" : "Load saved draft?"}
  description={pendingRecovery === "reset"
    ? "This deletes the unreadable saved draft. Autosave resumes with the card currently in the editor."
    : "If the saved draft loads, it will replace your current unsaved edits. Export the current card first to keep them."}
  confirmLabel={pendingRecovery === "reset" ? "Reset card draft" : "Load saved draft"}
  variant={pendingRecovery === "reset" ? "destructive" : "primary"}
  onconfirm={confirmDraftRecovery}
/>

<Modal
  bind:this={fileConfirmation}
  title="Open card file?"
  description="This replaces the card in the editor."
  ondismiss={closeCardFilePrompt}
>
  {#snippet footer()}
    <div class="template-actions">
      <button class="secondary" type="button" onclick={closeCardFilePrompt}>Cancel</button>
      <button type="button" onclick={applyCardFile}>Open card</button>
    </div>
  {/snippet}
</Modal>

<style>
  main {
    --select-border-color: var(--grey-4);
    max-inline-size: 76rem;
    margin-inline: auto;
    padding: 1.5rem 1rem 4rem;
  }

  header {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    margin-block-end: 1.5rem;
    gap: 0.75rem;
  }

  h1 {
    font-weight: var(--font-bold);
    font-size: clamp(1.75rem, 5vw, 3rem);
    line-height: var(--line-height-tight);
    font-family: var(--font-display);
    letter-spacing: var(--letter-spacing-tight);
  }

  button {
    min-inline-size: var(--size-control);
    min-block-size: var(--size-control);
    padding: 0.5rem 1rem;
    border-radius: var(--radius-control);
    background: var(--accent);
    color: var(--background);
    font-weight: var(--font-bold);
    transition: var(--transition-colors);

    &:not(:disabled):hover {
      background: var(--blue-2);
    }

    &:disabled {
      background: var(--card);
      color: var(--muted-foreground);
      cursor: default;
    }
  }

  .save-button {
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
  }

  .template-actions {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: 0.5rem;
  }

  .secondary {
    border: var(--border-width) solid var(--grey-4);
    background: var(--panel);
    color: var(--foreground);

    &:not(:disabled):hover {
      background: var(--card);
    }
  }

  .workspace,
  .controls {
    display: grid;
    align-items: start;
    gap: 1.25rem;
  }

  figure {
    justify-self: center;
    inline-size: min(100%, 42rem);
  }

  canvas {
    display: block;
    aspect-ratio: 1;
    inline-size: 100%;
    block-size: auto;
    background: var(--panel);
  }

  .adjust-background {
    cursor: move;
    touch-action: none;
  }

  .background-toggle {
    grid-column: 2;
    font-size: 1rem;

    &[aria-pressed="true"] {
      border-color: var(--accent);
    }
  }

  .preview-info {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
    align-items: center;
    margin-block-start: 0.5rem;
    gap: 0.5rem;
    color: var(--muted-foreground);
  }

  .preview-size {
    grid-column: 3;
    text-align: end;
  }

  .status {
    display: flex;
    align-items: start;
    justify-content: space-between;
    min-block-size: max(2lh, var(--size-control));
    margin-block-start: 0.25rem;
    gap: 0.5rem;
    color: var(--muted-foreground);

    &.status-warning {
      color: var(--red-2);
    }

    button {
      flex-shrink: 0;
    }
  }

  fieldset {
    display: grid;
    min-inline-size: 0;
    padding: 0.75rem;
    gap: 0.75rem;
    border: var(--border-width) solid var(--grey-7);
    border-radius: var(--radius-card);
    background: var(--panel);
  }

  legend {
    padding-inline: 0.5rem;
    color: var(--foreground);
    font-weight: var(--font-bold);
    font-family: var(--font-display);
  }

  .header-style,
  .typography-fields {
    --style-gap: 0.75rem;
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--style-gap);
  }

  .preset-field {
    position: relative;

    &::before {
      position: absolute;
      inset-block: calc(-1 * var(--style-gap)) 0;
      inset-inline-end: calc(var(--size-control) / 2);
      border-inline-start: var(--border-width) solid var(--grey-4);
      content: "";
      pointer-events: none;
    }

    &.last-field::before {
      inset-block-end: calc(var(--size-control) / 2);
    }
  }

  .preset-field input {
    position: relative;
  }

  label {
    display: grid;
    align-content: start;
    font-size: var(--text-md);
    cursor: pointer;
  }

  input:not([type="checkbox"], [type="range"]),
  textarea {
    inline-size: 100%;
    min-block-size: var(--size-control);
    padding: 0.5rem 0.625rem;
    border: var(--border-width) solid var(--grey-4);
    border-radius: var(--radius-control);
    background: var(--background);
    font: inherit;
    font-size: 1rem;
    user-select: text;
  }

  .main-content {
    block-size: 9rem;
  }

  input[type="color"] {
    cursor: pointer;
  }

  .toggle {
    grid-template-columns: auto 1fr;
    align-content: center;
    align-items: center;
    min-block-size: var(--size-control);
    gap: 0.5rem;
    font-size: 1rem;
    line-height: var(--line-height-snug);
    cursor: pointer;
  }

  .toggle :global(.toggle-input) {
    margin-block: 0;
  }

  #content-format {
    margin-block-start: -0.5rem;
    color: var(--muted-foreground);
    font-size: var(--text-sm);
  }

  #content-format a {
    color: var(--accent);
    text-decoration: underline;
  }

  summary {
    align-content: center;
    min-block-size: var(--size-control);
    color: var(--muted-foreground);
    font-size: var(--text-md);
    cursor: pointer;
  }

  .watermark-field {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    align-content: start;
    font-size: var(--text-md);
  }

  #watermark-value {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .watermark-menu {
    --watermark-border: var(--select-border-color);
    position: relative;

    &::before {
      position: absolute;
      inline-size: var(--style-gap);
      inset-block-start: 50%;
      inset-inline-end: 100%;
      border-block-start: var(--border-width) solid var(--grey-4);
      content: "";
      pointer-events: none;
    }

    &[open]:has(summary:focus-visible) {
      --watermark-border: var(--accent);
    }
  }

  .watermark-menu[open] summary {
    padding-block-end: var(--border-width);
    border-block-end: 0;
    border-end-start-radius: 0;
    border-end-end-radius: 0;

    &:focus-visible {
      outline: none;
    }
  }

  .watermark-menu summary {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding-inline: 0.5rem 0.75rem;
    gap: 0.25rem;
    border: var(--border-width) solid var(--watermark-border);
    border-radius: var(--radius-control);
    background: var(--background);
    color: var(--foreground);
    font-size: 1rem;
    list-style: none;

    &::-webkit-details-marker {
      display: none;
    }
  }

  .watermark-chevron {
    --size-icon: 1.5rem;
    flex-shrink: 0;
    color: var(--muted-foreground);
  }

  .watermark-options {
    z-index: 1;
    position: absolute;
    inset-block-start: 100%;
    inset-inline: 0;
    padding-inline: 0.5rem;
    border: var(--border-width) solid var(--watermark-border);
    border-block-start: 0;
    border-end-start-radius: var(--radius-control);
    border-end-end-radius: var(--radius-control);
    background: var(--background);
  }

  .typography-selection {
    margin-inline-start: 0.5rem;
    float: inline-end;
    text-align: end;
  }

  .typography-fields {
    margin-block-start: 0.75rem;
  }

  @media (min-width: 58rem) {
    .workspace {
      grid-template-columns: minmax(23rem, 5fr) minmax(0, 7fr);
      gap: 2rem;
    }

    figure {
      position: sticky;
      grid-row: 1;
      grid-column: 2;
      inset-block-start: 1rem;
    }

    .controls {
      grid-row: 1;
      grid-column: 1;
    }
  }
</style>
