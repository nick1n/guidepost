<script lang="ts">
  import { resolve } from "$app/paths";
  import { getActions } from "#lib/app/actions.ts";
  import BackToTop from "#lib/components/BackToTop.svelte";
  import KdCheckbox from "#lib/components/KdCheckbox.svelte";
  import Markdown from "#lib/components/Markdown.svelte";
  import Modal from "#lib/components/Modal.svelte";
  import Select from "#lib/components/Select.svelte";
  import { Effect, Fiber } from "effect";
  import { onMount } from "svelte";
  import { on } from "svelte/events";
  import { decodeBackgroundImage, useCardAssets } from "./card-assets";
  import { createCardPng, downloadCardPng } from "./card-download";
  import {
    backgrounds,
    bodySizeForPreset,
    bodySizeSteps,
    bodyTextColors,
    bodyTypefaces,
    bodyTypography,
    cardDefaults,
    cardFilename,
    cardSize,
    cardTypes,
    drawCard,
    headerWatermarkLabels,
    headerWatermarks,
    ribbonOptions,
    type Card,
    type CardType,
  } from "./card";
  import { cardFromTemplate, editedCardFields, initialCard, mergeTemplateEdits, templateOptions, type TemplateId } from "./templates";

  const types = Object.keys(cardTypes) as CardType[];
  const typographyFields = ["bodySize", "letterSpacing", "lineHeight", "bodyOffset", "horizontalOffset", "paragraphGap"] as const;
  const imageControls = [
    { field: "x", label: "Horizontal position", min: -100, max: 100 },
    { field: "y", label: "Vertical position", min: -100, max: 100 },
    { field: "scale", label: "Scale", min: 10, max: 300 },
    { field: "opacity", label: "Opacity", min: 0, max: 100 },
  ] as const;
  const [horizontalPosition, verticalPosition, imageScale] = imageControls;
  const imagePositionDefaults = { x: 0, y: 0, scale: 100 };
  let card = $state({ ...initialCard });
  let watermarkMenu: HTMLDetailsElement;
  const watermarkSummary = $derived.by(() => {
    const selected = card.headerWatermarks;
    if (selected.length === 0) return "None";
    return selected.length === 1 ? headerWatermarkLabels[selected[0]] : `${selected.length} selected`;
  });
  const presetSize = $derived(bodySizeForPreset(card));
  let preview = $state.raw<ReturnType<typeof drawCard>>();
  const activeSize = $derived(card.bodySizeStep === "Autofit" ? (preview ?? presetSize) : presetSize);
  let templateSelection = $state("");
  let confirmedTemplate: TemplateId | "" = "";
  let baseline = initialCard;
  let pendingTemplate: TemplateId | undefined;
  let templateConfirmation: Modal;
  let canvas = $state<HTMLCanvasElement>();
  let adjustingBackground = $state(false);
  const hasCustomImage = $derived(card.background === "Custom" && !!card.backgroundImage);
  const canAdjustBackground = $derived(hasCustomImage && adjustingBackground);
  let drag: { pointerId: number; clientX: number; clientY: number; x: number; y: number; bitmap: ImageBitmap } | undefined;
  let artwork = $state<ImageBitmap>();
  let assetError = $state("");
  let exportError = $state("");
  let exporting = $state(false);
  let exportedPreview: { png?: Blob } = {};
  let exportFiber: Fiber.Fiber<unknown, unknown> | undefined;
  let imageInput = $state<HTMLInputElement>();
  let imageUpload: Fiber.Fiber<unknown, unknown> | undefined;
  const actions = getActions();

  onMount(() => {
    const fiber = actions.run(
      useCardAssets((image) => (artwork = image)).pipe(Effect.tapError((error) => Effect.sync(() => (assetError = error.message)))),
    );
    return () => {
      removeBackgroundImage();
      if (exportFiber) Effect.runFork(Fiber.interrupt(exportFiber));
      Effect.runFork(Fiber.interrupt(fiber));
    };
  });

  function cancelImageUpload() {
    if (imageUpload) Effect.runFork(Fiber.interrupt(imageUpload));
    imageUpload = undefined;
  }

  function removeBackgroundImage() {
    cancelImageUpload();
    adjustingBackground = false;
    card.backgroundImage?.bitmap.close();
    card.backgroundImage = undefined;
  }

  function resetImagePosition() {
    if (!card.backgroundImage) return;
    drag = undefined;
    card.backgroundImage = { ...card.backgroundImage, ...imagePositionDefaults };
  }

  function clampImageControl(value: number, { min, max }: { min: number; max: number }) {
    return Math.max(min, Math.min(max, Math.round(value)));
  }

  function onpointerdown(event: PointerEvent & { currentTarget: HTMLCanvasElement }) {
    const image = card.backgroundImage;
    if (!canAdjustBackground || !image || !event.isPrimary || event.button !== 0) return;
    const { pointerId, clientX, clientY } = event;
    drag = { pointerId, clientX, clientY, x: image.x, y: image.y, bitmap: image.bitmap };
    event.currentTarget.setPointerCapture(pointerId);
  }

  function onpointermove(event: PointerEvent & { currentTarget: HTMLCanvasElement }) {
    const image = card.backgroundImage;
    if (!canAdjustBackground || !drag || event.pointerId !== drag.pointerId || image?.bitmap !== drag.bitmap) return;
    const { width, height } = event.currentTarget.getBoundingClientRect();
    const backgroundHeight = preview?.backgroundHeight ?? cardSize;
    const x = clampImageControl(drag.x + ((event.clientX - drag.clientX) / width) * 100, horizontalPosition);
    const y = clampImageControl(drag.y + ((event.clientY - drag.clientY) / height) * (cardSize / backgroundHeight) * 100, verticalPosition);
    if (x !== image.x || y !== image.y) card.backgroundImage = { ...image, x, y };
  }

  function onlostpointercapture(event: PointerEvent) {
    if (event.pointerId === drag?.pointerId) drag = undefined;
  }

  function zoomBackground(event: WheelEvent) {
    const image = card.backgroundImage;
    if (!canAdjustBackground || !image || event.ctrlKey || !event.deltaY) return;
    event.preventDefault();
    const step = event.deltaMode === WheelEvent.DOM_DELTA_PIXEL ? Math.max(1, Math.min(10, Math.abs(event.deltaY) / 20)) : 5;
    const scale = clampImageControl(image.scale - Math.sign(event.deltaY) * step, imageScale);
    if (scale !== image.scale) card.backgroundImage = { ...image, scale };
  }

  function uploadBackgroundImage(event: Event & { currentTarget: HTMLInputElement }) {
    const file = event.currentTarget.files?.[0];
    if (!file) return;
    event.currentTarget.value = "";
    cancelImageUpload();
    imageUpload = actions.run(
      decodeBackgroundImage(file).pipe(
        Effect.tap((bitmap) =>
          Effect.sync(() => {
            const previous = card.backgroundImage;
            previous?.bitmap.close();
            card.backgroundImage = { ...imagePositionDefaults, opacity: 100, ...previous, bitmap, name: file.name };
          }),
        ),
      ),
    );
  }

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
      if (card.bodySizeStep === "Autofit" && preview) card.paragraphGap = preview.paragraphGap;
      Object.assign(card, { bodySize, lineHeight });
    } else if (card.bodySizeStep === "Custom") {
      card.bodySize = cardDefaults.bodySize;
      card.lineHeight = cardDefaults.lineHeight;
    }
    card.bodySizeStep = size;
  }

  function loadTemplate(event: Event) {
    const select = event.currentTarget as HTMLSelectElement;
    const option = templateOptions.find(({ id }) => id === select.value);
    if (!option) {
      confirmedTemplate = "";
      return;
    }

    pendingTemplate = option.id;
    if (!editedCardFields(card, baseline).length) {
      applyTemplate();
    } else if (!templateConfirmation.show()) {
      closeTemplatePrompt();
    }
  }

  function applyTemplate(keepEdits = false) {
    if (!pendingTemplate) return;
    const nextCard = cardFromTemplate(pendingTemplate);
    if (keepEdits) {
      const merged = mergeTemplateEdits(nextCard, card, baseline);
      baseline = merged.baseline;
      card = merged.card;
    } else {
      removeBackgroundImage();
      baseline = nextCard;
      card = { ...nextCard };
    }
    confirmedTemplate = pendingTemplate;
    closeTemplatePrompt();
  }

  function closeTemplatePrompt() {
    pendingTemplate = undefined;
    templateSelection = confirmedTemplate;
    templateConfirmation.close();
  }

  function paint(element: HTMLCanvasElement) {
    canvas = element;
    const ctx = element.getContext("2d");
    preview = ctx && artwork ? drawCard(ctx, card, artwork) : undefined;
    exportedPreview = {};
    exportError = "";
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
    <button class="save-button" type="button" onclick={download} disabled={!canvas || !artwork || exporting} aria-busy={exporting}>
      <span class="control-icon i-material-symbols:download" aria-hidden="true"></span>
      Save PNG
    </button>
  </header>

  <div class="workspace">
    <figure>
      <div role="img" aria-label={card.title.trim() ? `Preview of ${card.title}` : "Card preview"}>
        <canvas
          {@attach paint}
          {@attach (element) => (canAdjustBackground ? on(element, "wheel", zoomBackground, { passive: false }) : undefined)}
          class={[canAdjustBackground && "adjust-background"]}
          {onpointerdown}
          {onpointermove}
          {onlostpointercapture}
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
          <span>Live preview</span>
          {#if hasCustomImage}
            <button
              class="secondary background-toggle"
              type="button"
              aria-pressed={adjustingBackground}
              onclick={() => (adjustingBackground = !adjustingBackground)}
            >
              Adjust background
            </button>
          {/if}
          <span class="preview-size">{cardSize} x {cardSize} px</span>
        </div>
        {#if canAdjustBackground}
          <p class="background-help">Drag to move the image. Scroll to zoom.</p>
        {/if}
        <p class="status" aria-live="polite">
          {#if assetError}
            {assetError}
          {:else if !artwork}
            Loading card templates…
          {:else if exportError}
            {exportError}
          {:else if preview?.footerOverflow}
            Shorten the footer text to fit it on the card.
          {:else if preview && !preview.fits}
            Shorten the body content to fit it on the card.
          {:else if preview?.bodyOverlap}
            Increase the line height to keep the body text from overlapping.
          {:else if preview?.bodyClipped}
            Adjust the body typography to keep the body text inside the card.
          {/if}
        </p>
      </figcaption>
    </figure>

    <div class="controls">
      <fieldset>
        <legend>Style</legend>
        <label>
          Apply template
          <Select variant="dark" bind:value={templateSelection} onchange={loadTemplate} aria-describedby="template-help">
            <option value="">Choose a template</option>
            {#each templateOptions as { id, label } (id)}
              <option value={id}>{label}</option>
            {/each}
          </Select>
        </label>
        <p id="template-help">You can keep your edits when applying a template.</p>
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
          <div class="pair">
            <label>
              Body color
              <input type="color" bind:value={card.bodyColor} />
            </label>
            <div class="image-picker">
              <span id="background-image-label">Background image</span>
              <button
                class="secondary"
                type="button"
                aria-labelledby="background-image-action background-image-label"
                onclick={() => imageInput?.click()}
              >
                <span id="background-image-action">{card.backgroundImage ? "Change image" : "Choose image"}</span>
              </button>
              <input type="file" accept="image/*" bind:this={imageInput} onchange={uploadBackgroundImage} hidden />
            </div>
          </div>
          {#if card.backgroundImage}
            <div class="pair image-file">
              <span class="image-filename" title={card.backgroundImage.name}>{card.backgroundImage.name}</span>
              <button class="secondary" type="button" onclick={removeBackgroundImage}>Remove image</button>
            </div>
            <div class="pair">
              <label>
                Body text color
                <Select variant="dark" bind:value={card.bodyTextColor}>
                  {#each Object.entries(bodyTextColors) as [value, label] (value)}
                    <option {value}>{label}</option>
                  {/each}
                </Select>
              </label>
              {#each imageControls as { field, label, min, max } (field)}
                <label>
                  {label} ({card.backgroundImage[field]}%)
                  <input
                    type="range"
                    {min}
                    {max}
                    value={card.backgroundImage[field]}
                    aria-label={label}
                    oninput={(event) => {
                      const image = card.backgroundImage;
                      if (image) card.backgroundImage = { ...image, [field]: event.currentTarget.valueAsNumber };
                    }}
                  />
                </label>
              {/each}
              <button class="secondary reset-image" type="button" onclick={resetImagePosition}>Reset image position</button>
            </div>
          {/if}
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
                    bind:value={card[field]}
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
          <input type="text" bind:value={card.title} maxlength="90" />
        </label>
        <label>
          Subtitle
          <input type="text" bind:value={card.subtitle} maxlength="90" />
        </label>
        <label>
          Body
          <textarea class="main-content" bind:value={card.content} rows="6" maxlength="2500" aria-describedby="content-format"></textarea>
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
          <textarea bind:value={card.footer} rows="2" maxlength="90"></textarea>
        </label>
      </fieldset>
    </div>
  </div>
</main>

<BackToTop viewportThreshold={0.5} />

<Modal
  --modal-border-color="var(--grey-4)"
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
    font-size: 1rem;

    &[aria-pressed="true"] {
      border-color: var(--accent);
    }
  }

  .background-help {
    margin-block-start: 0.25rem;
    color: var(--muted-foreground);
    font-size: var(--text-md);
    text-align: center;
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
    min-block-size: 1lh;
    margin-block-start: 0.25rem;
    color: var(--red-2);
    font-size: var(--text-md);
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

  .pair {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 9rem), 1fr));
    gap: 0.75rem;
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

  input[type="range"] {
    inline-size: 100%;
    min-block-size: var(--size-control);
  }

  .image-picker {
    display: grid;
    align-content: start;
  }

  #background-image-label {
    font-size: var(--text-md);
  }

  .image-file {
    align-items: center;
  }

  .reset-image {
    align-self: end;
  }

  .image-filename {
    display: -webkit-box;
    overflow: hidden;
    overflow-wrap: anywhere;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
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

  #content-format,
  #template-help {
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
