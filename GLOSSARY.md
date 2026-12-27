# Domain glossary

## Catalog

- **Catalog** groups Kingdom Death products, components, editions, and their relationships.
- **Item** groups all editions of one product or component.
- **Edition** identifies a release by format, production run, or rules version. Its ID stays fixed when its label changes.
- **Product** can be acquired separately, including a box, bundle, model, or digital release.
- **Included-only component** comes with a product and has no standalone sale in the catalog.
- **Inclusion** links a parent product to a supplied item or edition. Lists can be partial.
- **Equivalence** lets one edition cover another's content without granting ownership or its additional inclusions.
- **Upgrade recipe** covers a target edition when every referenced edition is present. Separate recipes are alternatives.
- **Shop stock** records in stock, out of stock, or missing from the shop snapshot. Without evidence, stock is unknown.
- **Availability** records whether an edition can currently be obtained through its listing.

## Collection

- **Collection entry** records one collector's choices for an item and edition.
- **Product ownership** records an explicit acquisition. Coverage alone never grants ownership.
- **Coverage** describes content supplied through acquisitions, inclusions, equivalences, or upgrades, subject to missing overrides.
- **Missing override** excludes an edition and the contents it supplies. Independent sources can still cover those contents.
- **Wish** records interest in acquiring an edition.
- **Copy number** is a numbered copy's serial number, independent of quantity owned.
- **Listed-content progress** measures coverage of explicitly listed contents only.

## Catalog workflows

- **Catalog review** proposes changes with supporting evidence and unresolved matches.
- **Catalog publication** applies reviewed changes, mappings, tags, archives, and reports.
- **Release resolution** matches shop variants to editions using reviewed characteristics.
- **Workbook mapping** links rows and release choices in one spreadsheet snapshot to stable item and edition IDs. Row numbers identify source cells only.

## Campaign (proposed)

The [campaign proposal](docs/kdm-campaign-design.md) uses these terms.

- **Content selection** captures covered gameplay when chosen. Later collection changes leave selected editions and rules intact.
- **Campaign rules version** fixes the campaign's rules independently of players' collections.
- **Command** requests a gameplay change.
- **Event** records an accepted change.
- **Action** groups all events from one accepted command into a single undo step.
- **Sequential undo** reverses the latest active action first, across all players and phases.
