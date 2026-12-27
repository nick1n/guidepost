---
name: kdm-catalog-update
description: Review Kingdom Death shop updates for catalog matches, new items, physical model sizes, numbered run sizes, and missing tags. Use cached evidence by default. Confirm unresolved decisions before applying changes.
---

# KDM catalog update

Read [AGENTS.md](../../../AGENTS.md), the [catalog guide](../../../docs/kdm-catalog.md), and the [catalog workflows](../../../docs/catalog-workflows.md). Capture the catalog and maintenance-file baseline before editing.

## Scope and evidence

- `$kdm-catalog-update` reviews saved evidence for new listings, existing matches, and missing tags on products in pending articles. Use the latest article when no announcements are pending. Include restocks and unchanged matches. Exclude community showcases and listings excluded by the catalog rules.
- Append `Refresh the shop first` for `pnpm catalog:update --fetch`. Otherwise use saved caches and run `pnpm catalog:update` offline if the staged review is stale. Report missing caches with the fetch command. Staging can update the tracked news export without acknowledging imports.
- Supplied handles, URLs, or pasted resolution lines limit item and tag review to that list. Follow explicit decisions such as `new model`, `new beta`, `new painters edition of item-id`, or `matches item-id / edition-id`. Include unrelated price and availability changes only when the user requests the full update. This is an interactive review. Leave scheduling, commits, and pushes to separate requests.

Check evidence dates and review inputs. Search all categories, editions, aliases, current and historical handles, and reviewed mappings before proposing a new identity. Compare descriptions, contents, sculpts, materials, gameplay, and release variants. Distinguish replacement listings, new editions, new items, bundles or sets, and exclusions. Use `scripts/catalog/identity.mts` for new edition IDs and collision checks. Leave unsupported facts absent.

Check article text and listing descriptions against comparable catalog items and the vocabulary in `scripts/catalog/data/tags.schema.json`. Use release-specific evidence for gameplay, scale, materials, named characters, settings, and monster family tags. Check physical, Sim, painter's scale, and bust releases separately and reconcile gameplay and Beta tags with `kind` and the edition flags. Costume tags can describe a family's inspiration. Holiday timing, marketing tags, and decorative cards alone do not establish tags or gameplay. Propose vocabulary changes and tag removals explicitly. Flag conflicts with reviewed facts.

## Check physical model sizes

For each new or existing physical model match in scope, including restocks and unchanged listings, compare the effective `edition.size ?? item.size` with the cached product description and contents in `.cache/kdm-catalog/shopify-products/`. Match the sculpt, release and variant before using a measurement. Check archived listings for missing details. Cite the handle and relevant wording in the review.

For this workbook, an explicitly listed model size or its base diameter in millimeters qualifies as evidence. Preserve owner-confirmed facts, including Monday Bust at 50 mm (`size: "50"`). Flag conflicting measurements or ambiguous bases in sets. Leave unknown sizes absent and keep reviewed values when listings are silent. Never estimate from photos, similar models, scale tags or production counts. Keep `runSize` for numbered totals. Millimeters alone establish neither `scales` nor painter's scale tags.

Store the millimeter value as text in `size`. Use an item default for a shared size and edition overrides for differing releases. If only specific editions have evidence, set their sizes individually so unknown releases inherit nothing. Check all affected editions before changing a default. Sim and other digital releases have no physical size.

## Check art card sizes

Before matching dimensions or card names, extract visible text from the listing HTML and decode named and numeric character references. Normalize nonbreaking spaces, repeated whitespace, inch marks and multiplication signs. For example, treat `6&quot;&nbsp;&times;&nbsp;4&#34;` and `6" x 4"` as the same size. Check the decoded text for explicit measurements before inferring sizes from wording.

Check each physical edition's cached contents for both prints and cards, including on restocks. Use `edition.shopDescriptionIds ?? item.shopDescriptionIds` to find saved descriptions. Match the specific release and variant. Keep a set's extras with the set unless the component also includes them independently.

Record `artCards` using the [catalog guide](../../../docs/kdm-catalog.md). Map a large matte art print, large print or large art card to `lg` (6 x 4 inches) and a character art card to `sm` (5.75 x 3.5 inches). Record `["lg", "sm"]` when both appear. Explicit dimensions take precedence over inferred sizes. Preserve reviewed sizes when a listing is silent and flag conflicts. A certificate, generic character card or unspecified print alone is insufficient.

## Check numbered run sizes

1. Assume First Run and Deathgrey editions have numbered certificates. Set `numbered: true` unless the specific release is explicitly documented as unnumbered. This includes First Run variants of busts and Painter's Scale models. A missing photo or silent listing does not override the default. For all other editions, including Encore, require evidence of a numbered certificate or collector card. Print limits, stock counts, materials and character art cards alone do not qualify. Preserve [reviewed exceptions](../../../docs/kdm-catalog.md) and owner decisions. Check missing totals and revisit `runSizeUnconfirmed` estimates for numbered editions.
2. Match each edition to its listing and variant. Compare current and archived Shopify snapshots (including Black Friday) by capture date. Use the newest matching listing and reuse cached photos in `.cache/kdm-catalog/product-images/`. Check the first full-size photo after the thumbnail, then a packaging photo if the card is missing. With no fetch authorization, report missing evidence.
3. For authorized downloads require `--fetch`, serialize requests, and wait at least 31 seconds between image requests, including retries and redirects. Respect longer shared shop delays and cooldowns. Stop on HTTP errors. Cache each response and record the image URL, listing, edition and request time.
4. Zoom in on the certificate. Verify the sculpt and release, then read the printed total after `of`. Never copy a handwritten serial or transfer a First Run total to Deathgrey. A confirmed total replaces an estimate and clears `runSizeUnconfirmed`. Flag conflicting evidence for review.
5. Group all bust editions together, including `Bust: First Run`. Use the owner-approved default of 250 for numbered busts with no verified total. For other numbered editions, follow the catalog guide's same-label rule and record the leading count and sample size. Store each estimate as a numeric `runSize` with `runSizeUnconfirmed: true`. Collection cards and XLSX exports display the asterisk (for example, `of 500*`). Report confirmed, estimated, excluded and unresolved releases separately. Keep evidence under `temp/kdm-catalog/reports/`.

## Review and confirm

Stage proposed records, mappings, sizes, and tags under `temp/kdm-catalog/`. Keep the live catalog, reviewed mappings and tags, schemas, and ledger untouched until the relevant decisions are authorized.

Run `pnpm catalog:review` and link the generated HTML. Use `--review <path>` for alternate staged JSON. To include researched proposals, pass `--proposals <path>` with a JSON array of objects containing `item`, `proposal`, and `evidence`. Highlight decisions, evidence conflicts, and consequential changes. Summarize routine stock and ordering changes and state the proposed scope.

Confirm proposed matches, new items, model size changes, and tag changes that the user has not already authorized. Ask once for unresolved decisions, accepting corrections by handle and an option to defer. If confirmation is pending, name this skill and quote its confirmation rule. Proceed when the user-supplied decisions cover the full scope and the evidence resolves the facts.

## Apply and verify

Recheck inputs before writing. Rebuild drafts if the working tree changed and ask again only if the proposal's meaning or scope changes. Update the catalog and its reviewed mappings or `scripts/catalog/data/tags.json` together as needed. Use existing catalog ordering and tag helpers. Rerun `pnpm catalog:update` offline and inspect the diff for scope and Unicode damage.

- **Selected items** apply only approved source changes. Preserve the rest of the staged review and leave the news ledger unacknowledged. For approved stock changes, use the existing helpers with the complete shop snapshot. Catalog-wide refresh requires broader scope.
- **Full update** resolve all blockers and check the regenerated review against the approved scope before running `pnpm catalog:apply`. It applies every staged change and acknowledges the captured news posts. Regenerate the review if inputs change.
- **Shop descriptions** use the [publication workflow](../../../docs/catalog-workflows.md#publish-shop-descriptions). Check that current and historical copy exclude VAT, tax, duties, and customs notices. Preserve product text and raw evidence.

Run the [required checks](../../../AGENTS.md#required-checks) and the catalog encoding regression test when rewriting catalog text. Report additions, matches, model size changes and unresolved measurements, tag review results (including when no tags were needed), deferred work, and checks.
