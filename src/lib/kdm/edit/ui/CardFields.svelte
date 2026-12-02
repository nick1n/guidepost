<script lang="ts">
  import { resolve } from "$app/paths";
  import KdCheckbox from "#lib/components/KdCheckbox.svelte";
  import Modal from "#lib/components/Modal.svelte";
  import Select from "#lib/components/Select.svelte";
  import { on } from "svelte/events";
  import BackgroundImageEditor from "./BackgroundImageEditor.svelte";
  import CardConfirmationActions from "./CardConfirmationActions.svelte";
  import type { createBackgroundEditor } from "./background-editor.svelte.ts";
  import {
    backgroundLabel,
    backgroundOptionGroups,
    bodySizeForPreset,
    bodySizeSteps,
    bodyTypefaces,
    bodyTypography,
    cardDefaults,
    cardHeaderBorder,
    cardTextLimits,
    cardTypes,
    headerWatermarkLabels,
    headerWatermarks,
    isRecipeCardType,
    isCustomCardType,
    ribbonOptionGroups,
    ribbonOptions,
    type Card,
    type CardType,
  } from "../card-model";
  import type { createEditorStore } from "../state/editor-store.svelte.ts";
  import { templateOptions, type TemplateId } from "../templates";

  let {
    draft,
    backgroundEditor,
    preview,
    oninteract,
  }: {
    draft: Pick<
      ReturnType<typeof createEditorStore>,
      "card" | "ready" | "template" | "applyTemplate" | "clearTemplateSelection" | "hasEdits"
    >;
    backgroundEditor: ReturnType<typeof createBackgroundEditor>;
    preview: { size: number; lineHeight: number; paragraphGap: number } | undefined;
    oninteract: () => void;
  } = $props();

  const cardTypeGroups = Object.entries(
    Object.groupBy(Object.keys(cardTypes) as CardType[], (type) => (isRecipeCardType(type) ? "Crafting recipes" : "Standard cards")),
  );
  const typographyFields = ["bodySize", "letterSpacing", "lineHeight", "horizontalOffset", "bodyOffset", "paragraphGap"] as const;
  const card = $derived(draft.card);
  let watermarkMenu: HTMLDetailsElement;
  const watermarkSummary = $derived.by(() => {
    const selected = card.headerWatermarks;
    if (selected.length === 0) return "None";
    return selected.length === 1 ? headerWatermarkLabels[selected[0]] : `${selected.length} selected`;
  });
  const ribbonLabel = $derived(ribbonOptions.find(({ value }) => value === card.ribbon)?.label);
  const presetSize = $derived(bodySizeForPreset(card));
  const activeSize = $derived(card.bodySizeStep === "Autofit" ? (preview ?? presetSize) : presetSize);
  const matchingTemplate = $derived(draft.hasEdits() ? "" : draft.template);
  let templateSelection = $derived(matchingTemplate);
  let pendingTemplate: TemplateId | undefined;
  let templateConfirmation: Modal;

  function notifyFieldInteraction({ target }: Event) {
    if (target instanceof Element && target.closest("input, select, textarea, button, label, summary")) oninteract();
  }

  function setType(type: CardType) {
    if (isCustomCardType(type)) {
      card.headerBorder = cardHeaderBorder(card);
      card.type = type;
      if (type === "Custom recipe") card.layout = "crafting-recipe";
      else delete card.layout;
      return;
    }
    if (isRecipeCardType(type)) {
      card.layout = "crafting-recipe";
    } else {
      delete card.layout;
    }
    if (!isRecipeCardType(type) && (!card.subtitle.trim() || card.subtitle === card.type.toLowerCase())) {
      card.subtitle = type.toLowerCase();
    }
    const { headerTop, headerBottom, headerWatermarks } = cardTypes[type];
    Object.assign(card, { type, headerTop, headerBottom, headerWatermarks });
    delete card.headerBorder;
  }

  function customizeHeader() {
    card.headerBorder = cardHeaderBorder(card);
    card.type = card.layout === "crafting-recipe" ? "Custom recipe" : "Custom";
  }

  function setHeaderColor(field: "headerTop" | "headerBottom" | "headerBorder", value: string) {
    if ((field === "headerBorder" ? cardHeaderBorder(card) : card[field]) === value) return;
    customizeHeader();
    card[field] = value;
  }

  function setHeaderWatermark(watermark: (typeof headerWatermarks)[number], checked: boolean) {
    card.headerWatermarks = headerWatermarks.filter((option) => (option === watermark ? checked : card.headerWatermarks.includes(option)));
    customizeHeader();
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
    templateSelection = matchingTemplate;
    templateConfirmation.close();
  }
</script>

<svelte:window onclick={closeWatermarkMenuOutside} onfocusin={closeWatermarkMenuOutside} {onkeydown} />

<div
  class="controls"
  inert={!draft.ready}
  onfocusin={notifyFieldInteraction}
  {@attach (element) => on(element, "click", notifyFieldInteraction)}
  oninput={notifyFieldInteraction}
  onchange={notifyFieldInteraction}
>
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
    <details>
      <summary>
        Card header
        <span class="section-selection">
          {ribbonLabel}, {card.type}
        </span>
      </summary>
      <div class="section-fields">
        <label>
          Ribbon banner
          <Select variant="dark" bind:value={card.ribbon}>
            <option value="None">None</option>
            {#each ribbonOptionGroups as group (group.label)}
              <optgroup label={group.label}>
                {#each group.options as { value, label } (value)}
                  <option {value}>{label}</option>
                {/each}
              </optgroup>
            {/each}
          </Select>
        </label>
        <div class="header-presets">
          <label>
            Card type
            <Select variant="dark" bind:value={() => card.type, setType}>
              {#each cardTypeGroups as [label, types] (label)}
                <optgroup {label}>
                  {#each types as type (type)}
                    <option value={type}>{type}</option>
                  {/each}
                </optgroup>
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
        </div>
        <div class="header-colors">
          <label>
            Header top
            <input type="color" bind:value={() => card.headerTop, (value) => setHeaderColor("headerTop", value)} />
          </label>
          <label>
            Header bottom
            <input type="color" bind:value={() => card.headerBottom, (value) => setHeaderColor("headerBottom", value)} />
          </label>
          <label>
            Header border
            <input type="color" bind:value={() => cardHeaderBorder(card), (value) => setHeaderColor("headerBorder", value)} />
          </label>
        </div>
      </div>
    </details>
    <details>
      <summary>
        Body appearance
        <span class="section-selection">
          {card.background === "Custom" && backgroundEditor.image ? "Custom image" : backgroundLabel(card.background)}{#if card.invertBody},
            Inverted{/if}
        </span>
      </summary>
      <div class="section-fields">
        <label>
          Body background
          <Select variant="dark" bind:value={card.background}>
            <option value="Custom">Custom</option>
            {#each backgroundOptionGroups as { label, options } (label)}
              <optgroup {label}>
                {#each options as { value, label } (value)}
                  <option {value}>{label}</option>
                {/each}
              </optgroup>
            {/each}
          </Select>
        </label>
        {#if card.background === "Custom"}
          <BackgroundImageEditor bind:bodyColor={card.bodyColor} bind:bodyTextColor={card.bodyTextColor} editor={backgroundEditor} />
        {/if}
        <div class="body-toggles">
          <label class="toggle">
            <KdCheckbox
              class="toggle-input"
              bind:checked={() => !!card.invertBody, (checked) => (card.invertBody = checked || undefined)}
            />
            <span>Invert body</span>
          </label>
          <label class="toggle">
            <KdCheckbox class="toggle-input" bind:checked={card.edgeRules} />
            <span>Add dividers above and below the content</span>
          </label>
          <label class="toggle">
            <KdCheckbox class="toggle-input" bind:checked={card.textOutline} />
            <span>Outline body text</span>
          </label>
        </div>
      </div>
    </details>
    <details>
      <summary>Body typography <span class="section-selection">{card.typeface}, {card.bodySizeStep}</span></summary>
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
      <textarea class="main-content" bind:value={card.content} rows="6" maxlength={cardTextLimits.content} aria-describedby="content-format"
      ></textarea>
    </label>
    <p id="content-format">
      Separate paragraphs with a blank line. Put <code>---</code> on its own line for a divider. Use <code>**bold**</code>,
      <code>*italics*</code>, and names like <code>[activation]</code> for <a href={resolve("/test/font")}>KD icons</a>.
    </p>
    <label>
      Footer
      <textarea bind:value={card.footer} rows="2" maxlength={cardTextLimits.footer}></textarea>
    </label>
  </fieldset>
</div>

<Modal
  bind:this={templateConfirmation}
  title="Apply template?"
  description="This card has edits. You can keep those edits and fill only untouched fields, or replace the entire card."
  ondismiss={closeTemplatePrompt}
>
  {#snippet footer()}
    <CardConfirmationActions
      cancel={closeTemplatePrompt}
      destructive={{ label: "Replace all fields", onclick: () => applyTemplate() }}
      confirm={{ label: "Keep my edits", onclick: () => applyTemplate(true) }}
    />
  {/snippet}
</Modal>

<style>
  .controls {
    display: grid;
    align-items: start;
    gap: 1rem;
  }

  fieldset {
    display: grid;
    min-inline-size: 0;
    padding: 0.75rem;
    padding-block-start: 0;
    gap: 0.75rem;
    border: var(--border-width) solid var(--grey-7);
    border-radius: var(--radius-card);
    background: var(--panel);
  }

  legend {
    color: var(--foreground);
    font-weight: var(--font-bold);
    text-align: right;
  }

  .section-fields,
  .typography-fields {
    --style-gap: 0.75rem;
    margin-block-start: var(--style-gap);
  }

  .section-fields,
  .header-presets,
  .header-colors,
  .typography-fields {
    display: grid;
    gap: var(--style-gap);
  }

  .header-presets,
  .typography-fields {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .header-presets,
  .header-colors {
    align-items: end;
  }

  .header-colors {
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 6.5rem), 1fr));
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

  .section-selection {
    max-inline-size: 55%;
    margin-inline-start: 0.5rem;
    float: inline-end;
    text-align: end;
  }

  @media (min-width: 58rem) {
    .controls {
      grid-row: 1;
      grid-column: 1;
    }
  }
</style>
