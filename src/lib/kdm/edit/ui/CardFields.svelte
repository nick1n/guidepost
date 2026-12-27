<script module lang="ts">
  import { cardTypes, cardTypeLayout, isActionLayout, isRecipeCardType, type CardType } from "../model/card";

  const cardTypeGroups = Object.entries(
    Object.groupBy(Object.keys(cardTypes) as CardType[], (type) => {
      if (isActionLayout(cardTypeLayout(type))) return "Actions";
      return isRecipeCardType(type) ? "Crafting recipes" : "Standard cards";
    }),
  );
  const typographyFields = [
    "bodySize",
    "letterSpacing",
    "lineHeight",
    "horizontalOffset",
    "bodyOffset",
    "paragraphGap",
    "bleedMargin",
  ] as const;
  type TypographyField = (typeof typographyFields)[number];
</script>

<script lang="ts">
  import { clamp } from "#lib/helpers.ts";
  import Field from "#lib/components/ui/Field.svelte";
  import { resolve } from "$app/paths";
  import KdCheckbox from "#lib/components/ui/KdCheckbox.svelte";
  import Accordion from "#lib/components/ui/Accordion.svelte";
  import Modal from "#lib/components/ui/Modal.svelte";
  import Select from "#lib/components/ui/Select.svelte";
  import BackgroundImageEditor from "./BackgroundImageEditor.svelte";
  import ModalAction from "#lib/components/ui/ModalAction.svelte";
  import type { createBackgroundEditor } from "./background-editor.svelte.ts";
  import { backgroundOptionGroups } from "../model/backgrounds";
  import {
    bodyAlignments,
    bodyParagraphGap,
    bodySizeForPreset,
    bodySizeOptions,
    bodyTypefaces,
    bodyTypography,
    cardDefaults,
    cardAccentColor,
    cardColor,
    cardTextLimits,
    applyCardType,
    customCardType,
    headerWatermarks,
    usesStackedHeader,
    ribbonOptionGroups,
    setBodySizeStep,
    setBodySpacing,
    type Card,
    type CardColorField,
  } from "../model/card";
  import type { createEditorStore } from "../state/editor-store.svelte.ts";
  import { templateOptions, type TemplateId } from "../model/templates";

  interface Props {
    draft: Pick<
      ReturnType<typeof createEditorStore>,
      "card" | "ready" | "template" | "applyTemplate" | "clearTemplateSelection" | "hasEdits"
    >;
    backgroundEditor: ReturnType<typeof createBackgroundEditor>;
    preview: { size: number; lineHeight: number; paragraphGap: number } | undefined;
  }

  let { draft, backgroundEditor, preview }: Props = $props();

  const card = $derived(draft.card);
  const actionLayout = $derived(isActionLayout(card.layout));
  const stackedHeader = $derived(usesStackedHeader(card.layout));
  const recipeLayout = $derived(card.layout === "crafting-recipe");
  const cardColors = $derived.by((): [CardColorField, string][] => {
    if (actionLayout)
      return [
        ["primaryColor", card.layout === "innovation-action" ? "Tag and cost" : "Header title"],
        ["secondaryColor", "Header subtitle"],
        ["accentColor", "Header requirements"],
      ];
    if (recipeLayout)
      return [
        ["primaryColor", "Header title"],
        ["secondaryColor", "Header subtitle"],
        ["accentColor", "Footer banner"],
      ];
    return [
      ["primaryColor", "Header top"],
      ["secondaryColor", "Header bottom"],
      ["accentColor", "Header border"],
    ];
  });
  let watermarkMenu = $state<HTMLDetailsElement>();
  const watermarkSummary = $derived.by(() => {
    const selected = card.headerWatermarks;
    if (selected.length === 0) return "None";
    return selected.length === 1 ? selected[0] : `${selected.length} selected`;
  });
  const bodyBackgroundLabel = $derived(card.background === "Custom" && backgroundEditor.image ? "Custom image" : card.background);
  const presetSize = $derived(bodySizeForPreset(card));
  const activeSize = $derived(card.bodySizeStep === "Autofit" ? (preview ?? presetSize) : presetSize);
  const matchingTemplate = $derived(draft.hasEdits() ? "" : draft.template);
  let templateSelection = $derived(matchingTemplate);
  let pendingTemplate: TemplateId | undefined;
  let templateConfirmation: Modal;

  function setType(type: CardType) {
    applyCardType(card, type);
  }

  function customizeHeader() {
    if (!stackedHeader) card.accentColor = cardAccentColor(card);
    card.type = customCardType(card.layout);
  }

  function setCardColor(field: CardColorField, value: string) {
    if (cardColor(card, field) === value) return;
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

  function isPresetTypographyField(field: TypographyField) {
    return field === "bodySize" || field === "lineHeight";
  }

  function typographyInput(field: TypographyField) {
    if (field === "bodySize") return activeSize.size;
    if (field === "lineHeight") return Number(activeSize.lineHeight.toFixed(4));
    if (field === "paragraphGap") {
      const gap = bodyParagraphGap(card);
      return gap === undefined ? undefined : Number(gap.toFixed(4));
    }
    if (field === "bleedMargin") return card.bleedMargin ?? cardDefaults.bleedMargin;
    return card[field];
  }

  function setTypographyInput(field: TypographyField, input: HTMLInputElement, commit = false) {
    const entered = input.valueAsNumber;
    const hasNumber = Number.isFinite(entered);
    if (!isPresetTypographyField(field)) {
      if (!commit) setBodySpacing(card, field, hasNumber ? entered : undefined);
      return;
    }

    const { min, max } = bodyTypography[field];
    const valid = hasNumber && entered >= min && entered <= max;
    if ((!valid && !commit) || entered === typographyInput(field)) return;
    const value = hasNumber ? clamp(min, entered, max) : cardDefaults[field];
    // Only choosing Custom explicitly should copy Autofit's temporary paragraph gap.
    const { size, lineHeight } = activeSize;
    setBodySizeStep(card, "Custom", { size, lineHeight });
    card[field] = value;
    if (commit) input.value = String(value);
  }

  function setMainTextSize(size: Card["bodySizeStep"]) {
    setBodySizeStep(card, size, preview);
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

<div class="controls" inert={!draft.ready}>
  <fieldset>
    <legend>Style</legend>
    <label>
      <span class="label-text">Apply template</span>
      <Select variant="dark" bind:value={templateSelection} onchange={loadTemplate}>
        <option value="">Choose a template</option>
        {#each templateOptions as { id, label } (id)}
          <option value={id}>{label}</option>
        {/each}
      </Select>
    </label>
    <Accordion class="editor-accordion" title="Card header" detail={`${card.ribbon}, ${card.type}`}>
      <div class="section-fields">
        <label>
          <span class="label-text">Ribbon banner</span>
          <Select variant="dark" bind:value={card.ribbon}>
            <option value="None">None</option>
            {#each ribbonOptionGroups as group (group.label)}
              <optgroup label={group.label}>
                {#each group.options as ribbon (ribbon)}
                  <option value={ribbon}>{ribbon}</option>
                {/each}
              </optgroup>
            {/each}
          </Select>
        </label>
        <div class="header-presets">
          <label>
            <span class="label-text">Card type</span>
            <Select variant="dark" bind:value={() => card.type, setType}>
              {#each cardTypeGroups as [label, types] (label)}
                <optgroup {label}>
                  {#each types as type (type)}
                    <option value={type}>{type.replace(/ Action$/, "")}</option>
                  {/each}
                </optgroup>
              {/each}
            </Select>
          </label>
          <div class="watermark-field">
            <span id="watermark-label">Header watermarks</span>
            <Accordion
              class="watermark-menu"
              title={watermarkSummary}
              titleId="watermark-value"
              bind:element={watermarkMenu}
              aria-labelledby="watermark-label watermark-value"
            >
              <div class="watermark-options">
                {#each headerWatermarks as watermark (watermark)}
                  <Field label={watermark} inline>
                    {#snippet children({ id })}
                      <KdCheckbox
                        {id}
                        bind:checked={() => card.headerWatermarks.includes(watermark), (checked) => setHeaderWatermark(watermark, checked)}
                      />
                    {/snippet}
                  </Field>
                {/each}
              </div>
            </Accordion>
          </div>
        </div>
        <div class="header-colors">
          {#each cardColors as [field, label] (field)}
            <Field {label}>
              {#snippet children({ id })}
                <input {id} type="color" bind:value={() => cardColor(card, field), (value) => setCardColor(field, value)} />
              {/snippet}
            </Field>
          {/each}
        </div>
      </div>
    </Accordion>
    <Accordion class="editor-accordion" title="Body appearance" detail={bodyBackgroundLabel + (card.invertBody ? ", Inverted" : "")}>
      <div class="section-fields">
        <label>
          <span class="label-text">Body background</span>
          <Select variant="dark" bind:value={card.background}>
            <option value="Custom">Custom</option>
            {#each backgroundOptionGroups as { label, options } (label)}
              <optgroup {label}>
                {#each options as background (background)}
                  <option value={background}>{background}</option>
                {/each}
              </optgroup>
            {/each}
          </Select>
        </label>
        {#if card.background === "Custom"}
          <BackgroundImageEditor bind:bodyColor={card.bodyColor} bind:bodyTextColor={card.bodyTextColor} editor={backgroundEditor} />
        {/if}
        <div class="body-toggles">
          <Field label="Invert body" inline>
            {#snippet children({ id })}
              <KdCheckbox {id} bind:checked={() => !!card.invertBody, (checked) => (card.invertBody = checked || undefined)} />
            {/snippet}
          </Field>
          <Field label="Add dividers above and below the content" inline>
            {#snippet children({ id })}<KdCheckbox {id} bind:checked={card.edgeRules} />{/snippet}
          </Field>
          <Field label="Outline body text" inline>
            {#snippet children({ id })}<KdCheckbox {id} bind:checked={card.textOutline} />{/snippet}
          </Field>
          {#if !card.footer.trim()}
            <Field label="Reserve footer space" inline>
              {#snippet children({ id })}
                <KdCheckbox
                  {id}
                  bind:checked={() => !!card.reserveFooterSpace, (checked) => (card.reserveFooterSpace = checked || undefined)}
                />
              {/snippet}
            </Field>
          {/if}
        </div>
      </div>
    </Accordion>
    <Accordion class="editor-accordion" title="Body typography" detail={`${card.typeface}, ${card.bodySizeStep}`}>
      <div class="typography-fields">
        <label>
          <span class="label-text">Body typeface</span>
          <Select variant="dark" bind:value={card.typeface}>
            {#each bodyTypefaces as typeface (typeface)}
              <option value={typeface}>{typeface}</option>
            {/each}
          </Select>
        </label>
        <label>
          <span class="label-text">Text size preset</span>
          <Select variant="dark" bind:value={() => card.bodySizeStep, setMainTextSize}>
            {#each bodySizeOptions as label (label)}
              <option value={label}>{label}</option>
            {/each}
          </Select>
        </label>
        <label>
          <span class="label-text">Text alignment</span>
          <Select variant="dark" bind:value={card.alignment}>
            {#each Object.entries(bodyAlignments) as [value, label] (value)}
              <option {value}>{label}</option>
            {/each}
          </Select>
        </label>
        {#each typographyFields as field (field)}
          {const { label, ...limits } = bodyTypography[field]}
          {const isPresetField = isPresetTypographyField(field)}
          <label class={[isPresetField && "preset-field", field === "lineHeight" && "last-field"]}>
            <span class="label-text">{label} (px)</span>
            <input
              type="number"
              {...limits}
              placeholder={isPresetField ? undefined : "Auto"}
              value={typographyInput(field)}
              oninput={(event) => setTypographyInput(field, event.currentTarget)}
              onchange={(event) => setTypographyInput(field, event.currentTarget, true)}
            />
          </label>
        {/each}
      </div>
    </Accordion>
  </fieldset>

  <fieldset>
    <legend>Text</legend>
    <Field label="Title">
      {#snippet children({ id })}
        <input {id} type="text" bind:value={card.title} maxlength={cardTextLimits.title} />
      {/snippet}
    </Field>
    <Field label="Subtitle">
      {#snippet children({ id, describedBy })}
        {#if stackedHeader}
          <textarea {id} bind:value={card.subtitle} rows="3" maxlength={cardTextLimits.subtitle} aria-describedby={describedBy}></textarea>
        {:else}
          <input {id} type="text" bind:value={card.subtitle} maxlength={cardTextLimits.subtitle} aria-describedby={describedBy} />
        {/if}
      {/snippet}
      {#snippet help()}
        <p>
          Wrap text in <code>==</code> to highlight it.
          {#if stackedHeader}
            Put <code>---or---</code> on its own line between choices.
          {/if}
        </p>
      {/snippet}
    </Field>
    {#if actionLayout}
      <Field label={card.layout === "innovation-action" ? "Innovation tag" : "Tag"}>
        {#snippet children({ id })}<input
            {id}
            type="text"
            bind:value={card.additionalText}
            maxlength={cardTextLimits.additionalText}
            placeholder={card.layout === "innovation-action" ? "Music" : undefined}
          />{/snippet}
      </Field>
    {:else if card.layout === "armor-set"}
      <Field label="Armor bonus">
        {#snippet children({ id, describedBy })}
          <textarea {id} bind:value={card.additionalText} rows="3" maxlength={cardTextLimits.additionalText} aria-describedby={describedBy}
          ></textarea>
        {/snippet}
        {#snippet help()}
          <p>Enter the bonus on the first line and the hit locations below it.</p>
        {/snippet}
      </Field>
    {/if}
    <Field label="Body">
      {#snippet children({ id, describedBy })}
        <textarea
          {id}
          class="main-content"
          bind:value={card.content}
          rows="6"
          maxlength={cardTextLimits.content}
          aria-describedby={describedBy}></textarea>
      {/snippet}
      {#snippet help()}
        <p>Leave a blank line between paragraphs.</p>
      {/snippet}
    </Field>
    <Field label="Footer">
      {#snippet children({ id })}
        <textarea {id} bind:value={card.footer} rows="2" maxlength={cardTextLimits.footer}></textarea>
      {/snippet}
    </Field>
    <Accordion class="editor-accordion" title="Markdown help">
      <div class="markdown-help">
        <dl>
          <dt>Bold</dt>
          <dd><code>**bold**</code></dd>
          <dt>Italic</dt>
          <dd><code>*italic*</code></dd>
          <dt>Highlight</dt>
          <dd><code>==highlight==</code> in the subtitle, body, or footer.</dd>
          <dt><a href={resolve("/kdm/icons")}>KD icons</a></dt>
          <dd><code>:activation:</code></dd>
          <dt>One endeavor</dt>
          <dd><code>==:endeavor:==</code></dd>
          <dt>Two endeavors</dt>
          <dd><code>==:endeavor: :endeavor:==</code></dd>
          {#if actionLayout}
            <dt>Requirement</dt>
            <dd><code>:require: Forbidden Dance</code></dd>
          {:else if card.layout === "armor-set"}
            <dt>Hit location</dt>
            <dd><code>:hit-head:</code></dd>
            <dt>Dimmed location</dt>
            <dd><code>*:hit-arms:*</code></dd>
          {/if}
        </dl>
        {#if stackedHeader}
          <p>Separate subtitle choices like this.</p>
          <code>==:endeavor: :endeavor:== Educate<br />---or---<br />==:endeavor:== Test</code>
        {/if}
        <p>In the body, put <code>---</code> on its own line for a divider or <code>---or---</code> for a divider labeled “or”.</p>
        <p>Write one table row per line.</p>
        <code>| 1-3 | Gain 1 survival. |<br />| 4+ | Draw 1 resource. |</code>
      </div>
    </Accordion>
  </fieldset>
</div>

<Modal
  bind:this={templateConfirmation}
  title="Apply template?"
  description="This card has edits. You can keep those edits and fill only untouched fields, or replace the entire card."
  ondismiss={closeTemplatePrompt}
>
  {#snippet footer()}
    <ModalAction label="Cancel" onclick={closeTemplatePrompt} />
    <ModalAction label="Replace all fields" variant="destructive" onclick={() => applyTemplate()} />
    <ModalAction label="Keep my edits" variant="primary" onclick={() => applyTemplate(true)} />
  {/snippet}
</Modal>

<style>
  .controls {
    --fieldset-inset: 0.75rem;

    display: grid;
    align-items: start;
    gap: 1rem;
  }

  fieldset {
    display: grid;
    min-inline-size: 0;
    padding: var(--fieldset-inset);
    padding-block-start: 0;
    gap: 0.25rem;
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
    --style-gap: 0.25rem 0.75rem;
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
      border-inline-start: var(--border-width) solid var(--control-border);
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

  .main-content {
    block-size: 9rem;
  }

  label {
    display: grid;
    align-content: start;
  }

  .label-text,
  #watermark-label {
    font-weight: var(--font-bold);
  }

  .body-toggles,
  .watermark-options {
    --inline-field-font-size: 1rem;
  }

  .markdown-help {
    padding-block-start: 0.5rem;
    font-size: var(--text-md);
    overflow-wrap: anywhere;
  }

  .markdown-help dl {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 2fr);
    gap: 0.375rem 0.75rem;
  }

  .markdown-help dd {
    margin: 0;
  }

  .markdown-help p {
    margin-block-start: 0.75rem;
  }

  .markdown-help a {
    color: var(--accent);
    text-decoration: underline;
  }

  fieldset :global(.editor-accordion) {
    --accordion-hover-inset: var(--fieldset-inset);
    --accordion-padding: 0;
  }

  .watermark-field {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    align-content: start;
    font-size: var(--text-md);
  }

  .watermark-field :global(#watermark-value) {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .watermark-field :global(.watermark-menu) {
    --accordion-color: var(--foreground);
    --accordion-hover-background: transparent;
    --accordion-font-size: 1rem;
    --accordion-padding: 0 0.75rem 0 0.5rem;
    --watermark-border: var(--control-border);
    position: relative;

    &::before {
      position: absolute;
      inline-size: var(--style-gap);
      inset-block-start: 50%;
      inset-inline-end: 100%;
      border-block-start: var(--border-width) solid var(--control-border);
      content: "";
      pointer-events: none;
    }
  }

  .watermark-field :global(.watermark-menu[open]:has(> summary:focus-visible)) {
    --watermark-border: var(--control-focus);
  }

  .watermark-field :global(.watermark-menu[open] > summary) {
    padding-block-end: var(--border-width);
    border-block-end: 0;
    border-end-start-radius: 0;
    border-end-end-radius: 0;

    &:focus-visible {
      outline: none;
    }
  }

  .watermark-field :global(.watermark-menu > summary) {
    border: var(--border-width) solid var(--watermark-border);
    border-radius: var(--radius-control);
    background: var(--background);
    color: var(--accordion-color);
  }

  @media (hover: hover) {
    .watermark-field :global(.watermark-menu:has(> summary:hover:not(:focus-visible))) {
      --watermark-border: var(--control-hover-border);
    }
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

  @media (width < 58rem) {
    .controls {
      padding-block-end: var(--size-control);
    }

    fieldset:last-child {
      scroll-margin-block-end: var(--size-control);
    }
  }

  @media (min-width: 58rem) {
    .controls {
      grid-row: 1;
      grid-column: 1;
    }
  }
</style>
