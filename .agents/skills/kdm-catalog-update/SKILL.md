---
name: kdm-catalog-update
description: Review Kingdom Death shop updates for catalog matches, new items, and missing tags. Use cached evidence by default. Confirm unresolved decisions before applying changes.
---

# KDM catalog update

Read [AGENTS.md](../../../AGENTS.md), the [catalog guide](../../../docs/kdm-catalog.md), and the [catalog workflows](../../../docs/catalog-workflows.md). Capture the catalog and maintenance-file baseline before editing.

## Scope and evidence

- `$kdm-catalog-update` reviews saved evidence for new listings, existing matches, and missing tags on products in pending articles. Use the latest article when no announcements are pending. Include restocks and unchanged matches. Exclude community showcases and listings excluded by the catalog rules.
- Append `Refresh the shop first` for `pnpm catalog:update --fetch`. Otherwise use saved caches and run `pnpm catalog:update` offline if the staged review is stale. Report missing caches with the fetch command. Staging can update the tracked news export without acknowledging imports.
- Supplied handles, URLs, or pasted resolution lines limit item and tag review to that list. Follow explicit decisions such as `new model`, `new beta`, `new painters edition of item-id`, or `matches item-id / edition-id`. Include unrelated price and availability changes only when the user requests the full update. This is an interactive review. Leave scheduling, commits, and pushes to separate requests.

Check evidence dates and review inputs. Search all categories, editions, aliases, current and historical handles, and reviewed mappings before proposing a new identity. Compare descriptions, contents, sculpts, materials, gameplay, and release variants. Distinguish replacement listings, new editions, new items, bundles or sets, and exclusions. Use `scripts/catalog/identity.mts` for new edition IDs and collision checks. Leave unsupported facts absent.

Check article text and listing descriptions against comparable catalog items and the vocabulary in `scripts/catalog/data/tags.schema.json`. Use release-specific evidence for gameplay, scale, materials, named characters, settings, and monster family tags. Check physical, Sim, painter's scale, and bust releases separately and reconcile gameplay and Beta tags with `kind` and the edition flags. Costume tags can describe a family's inspiration. Holiday timing, marketing tags, and decorative cards alone do not establish tags or gameplay. Propose vocabulary changes and tag removals explicitly. Flag conflicts with reviewed facts.

## Review and confirm

Stage proposed records, mappings, and tags under `temp/kdm-catalog/`. Keep the live catalog, reviewed mappings and tags, schemas, and ledger untouched until the relevant decisions are authorized.

Run `pnpm catalog:review` and link the generated HTML. Use `--review <path>` for alternate staged JSON. To include researched proposals, pass `--proposals <path>` with a JSON array of objects containing `item`, `proposal`, and `evidence`. Highlight decisions, evidence conflicts, and consequential changes. Summarize routine stock and ordering changes and state the proposed scope.

Confirm proposed matches, new items, and tag changes that the user has not already authorized. Ask once for unresolved decisions, accepting corrections by handle and an option to defer. If confirmation is pending, name this skill and quote its confirmation rule. Proceed when the user-supplied decisions cover the full scope and the evidence resolves the facts.

## Apply and verify

Recheck inputs before writing. Rebuild drafts if the working tree changed and ask again only if the proposal's meaning or scope changes. Update the catalog and its reviewed mappings or `scripts/catalog/data/tags.json` together as needed. Use existing catalog ordering and tag helpers. Rerun `pnpm catalog:update` offline and inspect the diff for scope and Unicode damage.

- **Selected items** apply only approved source changes. Preserve the rest of the staged review and leave the news ledger unacknowledged. For approved stock changes, use the existing helpers with the complete shop snapshot. Catalog-wide refresh requires broader scope.
- **Full update** resolve all blockers and check the regenerated review against the approved scope before running `pnpm catalog:apply`. It applies every staged change and acknowledges the captured news posts. Regenerate the review if inputs change.
- **Shop descriptions** use the [publication workflow](../../../docs/catalog-workflows.md#publish-shop-descriptions). Check that current and historical copy exclude VAT, tax, duties, and customs notices. Preserve product text and raw evidence.

Run the [required checks](../../../AGENTS.md#required-checks) and the catalog encoding regression test when rewriting catalog text. Report additions, matches, tag review results (including when no tags were needed), deferred work, and checks.
