# KDM catalog guide

See [catalog workflows](catalog-workflows.md) for commands, sources, caches, and reports.

| File                                                                                                              | Purpose                                     |
| ----------------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| [Catalog](../static/kdm/catalog/data.json), [schema](../static/kdm/catalog/data.schema.json)                      | Product facts and relationships             |
| [Workbook map](../static/kdm/catalog/workbook-map.json), [schema](../static/kdm/catalog/workbook-map.schema.json) | Source rows and catalog edition IDs         |
| [News export](../scripts/news/shop-links.json)                                                                    | Cached announcement dates and product links |

Product `.js` prices are cents. Sim `products.json` prices are dollars before normalization. Offline updates prefer `.js` caches and also accept older `.json` caches. Use source tags as evidence to review. [Availability](catalog-workflows.md#refresh-availability-or-fill-editions) uses the complete shop snapshot.

Reviewed fallback: undated Encore without a release window inherits First Run's date, or Deathgrey's if First Run has none.
Known Encore dates stay unchanged.

Record `artCards` on each physical edition for the miniature workbook. Use `["lg"]` for 6 x 4 inches, `["sm"]` for 5.75 x 3.5 inches, or `["lg", "sm"]` for both. Omit the field when neither size is supported. A shared row shows the union of its editions' sizes.
Preserve original workbook checkboxes and add sizes supported by the matching physical release. When measurements are absent, infer `lg` from a large matte art print, large print or large art card, and `sm` from a character art card. Check for both independently. Explicit measurements take precedence. A generic character card, certificate or print without a size does not establish a format. Keep packaging extras with the edition that supplies them.

Use `runSize` for tracking numbered certificates and collector cards. Match the product, sculpt and release, then read the total after `of`.
Assume First Run and Deathgrey editions have numbered certificates unless explicitly documented otherwise. Set `numbered: true` even when a listing omits the certificate. This includes First Run variants of busts and Painter's Scale models. Do not infer signing or a confirmed total from this default.
For other editions, including Encore, require evidence of a numbered certificate or collector card. Print limits, quantities sold, materials and character art cards alone do not establish numbering. Keep production quantities in notes when numbering is unsupported.
Distinguish Deathgrey's `1st production run` from the separate First Run edition.
Group all bust editions together for run-size comparisons, including `Bust: First Run`. Use the owner-approved estimate of 250 for numbered busts without a verified total.
For other numbered releases without a verified total, use the most frequent confirmed `runSize` among other numbered physical editions with the same release label.
Exclude estimates from the count. If the most frequent value is tied or there are no peers, leave the total open for review.
Set `runSizeUnconfirmed: true` on the edition alongside an estimated `runSize`. Remove the flag when evidence confirms the total, even if the number stays the same.
Preserve release-specific owner confirmations and estimates, including uncertainty notes. Black Friday Ninja - Variant's
2021 Deathgrey release was limited to 200 copies. Deathmas Apotheosis (2023) has an estimated run of 50, with 46 copies reported.

Painter's scale requires explicit release-specific wording or owner confirmation; base diameter is insufficient.
Use `scales` for confirmed values (`mini`, `tiny`, `small`, `medium`, `large`, `xl` for painter's scale).
Item values apply to every edition. Edition values add marks only to that release. Use edition fields alone when releases differ.
Treat scale tags as review leads. Never infer scale from millimeters. Omit unknown scales.
Death High Intimacy Couple and Necromancer Boss's archival remaster are standard scale.
Evidence remains in `.cache/kdm-catalog/product-images/` and `temp/kdm-catalog/reports/`.

## Product, content, and ownership

Use `includes` to reference shared canonical content. A simple product may represent its own contents; do not create
editions solely to duplicate packaging or suppress prices. Genuine non-sale components use `includedOnly: true` without `prices`.

Inclusions and upgrades describe coverage. Use explicit ownership commands for acquisitions, including bundle and named-set purchases. Lists may be partial. Change reviewed bundle contents only after another review. See [ownership and coverage](kdm-architecture.md#product-ownership-and-content-coverage) for runtime behavior.

Current data rules:

- Preserve reviewed kinds. Models with gameplay use `kind: "box"`; sculpt prototypes do not establish Beta gameplay. Bundle gameplay respects included editions and overrides.
- Use the schema's edition-label enum. Add child items only for separately cataloged products or reviewed components, not every miniature in a box.
- `requires` lists dependencies beyond core and its contents; omit empty arrays. Keep optional, partial, and campaign-specific restrictions in notes without repeating dependencies.
- Future Box releases use `Preorder` and Plastic material. Items with future releases retain `upcoming`.
- Deduplicate aliases without case or punctuation variants. Preserve reviewed monster role and family tags; do not guess roles. Shirts and dice retain `monster-...` tags but omit `monster`. Tyrant retains Dragon King and Tyrant family tags.

- Use inclusion `shortLabel` only when the parent makes part of the canonical name redundant, such as `Model`, `Armor`, or `Gameplay content`. It applies only within that relationship. Keep canonical names for unrelated contents and named variants.
- `included-only` contains items whose editions are all explicitly marked `includedOnly: true`. Mixed items retain their existing category and that flag on included-only editions. Parent `includes` references remain valid across categories.
- Edition labels describe the release and may repeat. Use `includedOnly: true` only for confirmed components available as part of another product; the UI derives that distinction. Included-only editions have no `prices` field because they are not separately sold. Shop matching excludes them. Workbook regeneration retains mapped IDs; a new legacy label reference prefers a unique standalone edition, otherwise requires an unambiguous included edition.
- Retail packaging alone does not establish a `Box` edition or White Box classification. Model-only Pinups keep their material or release labels, including `Plastic`, even when shop descriptions mention a white box. Use the reviewed product classification for gameplay boxes.

- Item IDs are permanent object keys. Explicit edition IDs are permanent lowercase kebab-case, unique within their item. Keep IDs when labels
  or facts change. Never reuse retired IDs. Creation tooling suggests initial IDs and rejects collisions. Products without explicit editions use `item`, or `bundle` for bundles. Beta editions use ordinary IDs and `beta: true`. All-Beta items use `kind: "beta"`, mixed items `kind: "box"`.
  Keep established product prefixes. Named boxed collections are sets; couples and grouped expansion miniatures are models.
- Matching models, busts, and painter's scale releases share an item. Keep model names in titles and format-first qualifiers in edition labels,
  such as `Painters: First Run` or `Remaster: First Run`; busts follow the same convention. Preserve item and edition IDs when renaming.
  Painter's scale is recorded in edition labels and tags, without a scale prefix on item IDs.
  Distinct themes, remasters, and unmatched models remain separate.
  Morgan's bust belongs to Morgan the Savior; White Speaker painter's scale belongs to White Speaker Koshka (formerly White Speaker).
  Senior Death High Allister and Thief Variant remain separate.
- For content items, Naked packaging belongs in the edition label, not the title or ID prefix. Keep the shop's original title as an alias. Bundles retain their Naked titles and ID prefixes.
- Gameplay defaults to false. Item `gameplay` appears only when true; editions store an override only when different. `gameplayContent` and notes belong on the item. Alternative names use `aliases`; `alt` is removed.
- Gameplay and Beta search tags do not set release flags. For content items, a `gameplay` tag requires at least one gameplay-bearing release;
  a gameplay-bearing item tagged `beta` requires a Beta edition. Beta sculpt/prototype tags alone do not establish gameplay.
  Review every edition separately, including physical releases when a Sim edition already has gameplay. Set `beta: true` on confirmed
  Beta gameplay editions, use `kind: "beta"` for all-Beta items, and preserve explicit model-only overrides and unconfirmed editions.
- Edition availability defaults to false. Store `available: true` only when at least one matching variant or warehouse in the complete shop snapshot is available. Metadata imports preserve existing stock and availability when the listing is unchanged; new editions wait for `catalog:availability`.
- `shop` stores `in-stock`, `out-of-stock`, or `missing` on editions, or on items without editions. Shared `shopUpdated` is a `YYYY-MM-DD` refresh date.
  Clear the affected `shop` and edition `available` fields after manually changing its handle or external URL.
  Missing shop evidence displays as stock unknown, independently of `available`. Only current-listing variants in the complete shop snapshot
  update stock states and availability. Historical mappings and individual product responses cannot override that snapshot.
  The `in-stock` tag is derived from edition shop states and removed when none remain in stock.
  Tag and metadata updates use existing shop states; `catalog:availability` updates them from the snapshot.
  [stock.mts](../scripts/catalog/stock.mts) owns stock, availability, link-health, and listing-invalidation operations. Tag sorting and validation
  share its stock predicate; workflow code chooses whether a stock observation also replaces availability.
- Prices are integer cents. Edition `prices` arrays retain observed selling and compare-at amounts, sorted lowest to highest. The range includes earlier prices after price changes. Missing prices are unknown; `[0]` is a known zero price. Lunar Aya's Sim price remains the user-authorized $7 estimate, documented in the report.
  When an item with a synthetic edition has a selling and compare-at price, the updater requests a reviewed explicit edition before importing those prices. Update shop and workbook mappings when converting a synthetic edition.
- For reviewed bundle comparisons, an unpriced edition may set `priceFrom` to one standalone edition ID on the same item.
  The target must have its own `prices`, match the format and simulator status, and have neither `includedOnly` nor `priceFrom`.
  Do not combine `prices` with `priceFrom`. This reference does not establish content equivalence or product ownership and does not
  supply a price to the edition's own card or collection value. Without an explicit reference, missing prices stay unknown;
  matching labels, materials, and `equivalentTo` never provide a price. Item-level `price` applies only to synthetic item/bundle editions.
- Shared shop handles live on the item; resolve external URLs with `edition.url ?? item.url`. Omit variant selectors. Use a reviewed
  preorder handle when it is the edition's current shop listing. Temporary preorder URLs belong in the announcement evidence.
  Physical sizes may inherit the item default; Sim has no model size.
- Exact dates remain edition `releaseDate`, formatted YYYY-MM-DD. Imprecise dates use `releaseWindow`; future quarters use YYYY Qn. Unknown run counts are omitted. Released expansion dates use the public shop launch announcement when only a month was documented.
- Every explicit edition records `format: "physical"` or `format: "digital"`. Sim entitlements also record `simulator: true`; digital 3D Files do not grant simulator access. Known `materials` and `numbered: true` are explicit facts. A release-specific `name` can supply alternate display wording.
- `includes` remains on the item. Child `editionId` selects a stable release ID on the referenced child item, and `parentEditionIds` selects releases on the containing item. IDs can repeat across different items. Sim references require explicit parent editions, which can include physical keys that grant digital access. Physical expansion contents are scoped to physical editions. Reverse membership is derived. Satan Pledge inclusions reference specific editions.
- Simulator keys share the `kingdom-death-simulator` content item. All three keys include the Core Sim edition. The Illusionist and Master Dwelling editions each list their art card and physical key together as one component, in Plastic and Photoresin respectively. The Master Dwelling Key also lists the Sim editions of released Monster expansions, vignettes, and the first four Wanderers (Aeneas, Candy & Cola, Death Drifter, and Goth). Add eligible future releases as explicit inclusions when reviewing the catalog. Sim bundles already supply the same expansions individually.
- Both catalog and master tag files share category and item ordering. Content starts with core, then expansions sorted by release date, then all remaining items alphabetically by `sortKey ?? itemId`. Homebrew puts CCG-tagged items first, sorting each group alphabetically by `sortKey ?? itemId`. Accessories list Other, Comics, Dice, and Shirts in that order, alphabetized by display name within each group. Matching names sort by item ID. Remaining categories sort alphabetically by `sortKey ?? itemId` within their existing groups. Optional `sortKey` uses lowercase kebab-case and changes ordering only, never identity; equal keys sort by item ID. The master tags file follows this catalog item order. Editions sort with Sim first, then by release date or release window, oldest first. Undated editions come last. Equal dates use the established release-label order as a tie-breaker.
- Item fields are alphabetical. Edition fields start with `id`, then `label`; inclusion-object fields start with `item`, followed by alphabetical fields. Catalog write commands preserve this property order; array contents and their established ordering remain unchanged.

The schema retains ID-pattern rules and basic field validation without conditional branches. The CLI additionally checks references, cycles, edition labels, real dates, normalization, and ordering.
`pnpm catalog:validate` also checks that `shopDescriptionIds` resolve to saved descriptions and agree with the catalog's listing associations.
If a shop handle edit produces a mismatch, [resync the descriptions](catalog-workflows.md#publish-shop-descriptions) and rerun validation.

## Workbook mapping

Share a row between included-only and standalone models within an item when material, scale, and identity match unambiguously. Keep conflicting named variants separate and request a selection for ambiguous material or runs.

Exported model titles omit `Box`. Deathgrey uses the First Run column while keeping its label and material. Explicitly labeled Encore releases use the Encore column. Keep M, N, and O alternatives separate and general personal values scoped to their source row.

The [workbook workflow](catalog-workflows.md#workbook-map) covers stable references, private inputs, and validation. See the [architecture](kdm-architecture.md#collection-scope-and-existing-behavior) for import, export, and backup behavior.

## Item notes and review decisions

Fade's 2016 promotional release and later physical and Sim releases belong to `pillar-fade`, displayed as Pillar - Fade.
The 2016 release is labeled `Promo` and uses edition ID `promo` because the merged item's `box` ID already identifies the 2025 release.
Workbook references formerly pointing to `fade` / `box` now point to `pillar-fade` / `promo`. All three editions have gameplay;
this grouping does not establish content equivalence between releases.

Percival's original resin releases, 2024 promo, and later Pillar releases share `pillar-percival`.
The resin editions retain `first-run` and `encore` and remain model-only. The 2024 release is `promo`, labeled `Promo`,
while `box` continues to identify the 2025 Pillar release. Workbook references formerly under `percival` follow those moved editions;
the historical `percival-1` shop listing maps to the promo. Grouping does not establish content equivalence.

Item `notes` describe contents, sculpt differences, packaging, production history, and useful release details for collectors.
Keep maintenance instructions, source comparisons, and matching decisions here or in local reports.

Cached publication dates may describe restocks. Earlier known releases take precedence; use the reviewed creation-date fallback when
creation year is at least one year earlier than publication year.

| Item                                    | Review decision                                                                                                                                                                                                                                                                                         |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `armor-kit-dragon-king`                 | The retained Naked edition uses the 2015-11-23 creation date and Black Friday 2015 tag, replacing 2021-11-26; the 2025 publication is a listing update. The duplicate included Plastic edition was removed after its contents were confirmed equivalent.                                                |
| `armor-kit-gorment`                     | Standalone Gorm merged into Gorment. The retained Naked edition uses the 2015-11-23 creation date and Black Friday 2015 tag, rather than the 2025 listing update. The duplicate included Plastic edition was removed after its contents were confirmed equivalent.                                      |
| `armor-kit-lantern`                     | Naked matches Lantern Armor Kit and retains its earlier release date.                                                                                                                                                                                                                                   |
| `armor-kit-leather`                     | Naked matches Leather Armor Kit and retains its earlier release date.                                                                                                                                                                                                                                   |
| `armor-kit-screaming`                   | Naked matches Screaming Armor Kit and retains its earlier release date.                                                                                                                                                                                                                                 |
| `armor-kit-spider-silk`                 | Naked matches Spider Silk Armor Kit and uses its 2015-11-23 creation date. The duplicate included Plastic edition was removed after its contents were confirmed equivalent.                                                                                                                             |
| `pinup-ramette-and-nightmare-ram-armor` | Standalone box uses creation date 2022-06-27, more than a year before publication/restock. Both models retain earlier Pinups of Death IV dates.                                                                                                                                                         |
| `shadow-box-holy-lands`                 | Undated Encore inherits First Run's 2026-04-01 announcement under the reviewed fallback.                                                                                                                                                                                                                |
| `apotheosis`                            | Only Male Apotheosis and the Deathmas, Deathmas 2024, Easter, Halloween, and Valentines versions share this item. Female, Pinup, and May 2026 Apotheosis remain separate. Easter's old female tag conflicted with its source note identifying a reworked male sculpt; the combined item is tagged male. |
| `parasite-queen`                        | The cached Screaming God Expansion description confirms inclusion, with no standalone release or price.                                                                                                                                                                                                 |
| `screaming-god`                         | The cached Screaming God Expansion description confirms inclusion, with no standalone release or price.                                                                                                                                                                                                 |
| `kings-coins`                           | The prize listing uses the cached Shopify creation date, 2023-01-30, rather than the later publication date. The prize's $0 price is distinct from the original retail release's unknown MSRP.                                                                                                          |
| `vignette-of-death-collection`          | Regional listings map to the same 2025 bundle. Its contents are fixed to the three physical vignettes released at that time; future vignettes and Sim editions are not added automatically.                                                                                                             |
| `set-promos-of-death`                   | Tentative 2027 release uses `releaseWindow`, not an exact date.                                                                                                                                                                                                                                         |

The catalog owner confirmed identical models in 19 reviewed Naked/Plastic armor-kit pairs. Keep the sold Naked edition with its
price and date; if both editions were included-only, keep Plastic. Inclusions and local workbook targets use the retained ID.
Resin remains distinct. Included-only components retain reviewed parent dates or windows and omit prices; a Naked label alone
does not establish a standalone sale. Do not extend this normalization to unreviewed pairs.

Use one edition when the box and standalone offering supply the same reviewed model release. Keep the standalone ID and redirect
catalog and workbook references to it. Compare the sculpt, scale, contents, and recorded release dates before consolidating.
Use `equivalentTo` when distinct releases contain the same reviewed miniature and gameplay.
When a box adds gameplay, it can fulfill the model-only release through `completedBy`. Use shared miniature references when the
gameplay and models already have their own catalog records.

Pinups of Death III, IV, and V share model coverage with the standalone Plastic editions that the publisher identifies as the same
miniatures from those collections. The publisher's boxed IV contents identify Pinup Apotheosis as the same remastered sculpt.
[Boxed collection contents](https://shop.kingdomdeath.com/products/pinups-of-death-1-5-bundle),
[Pinup Apotheosis](https://shop.kingdomdeath.com/products/pinup-apotheosis-1),
[Pinup Scout of Death](https://shop.kingdomdeath.com/products/pinup-scout-of-death), and
[Pinup Faceless Survivor](https://shop.kingdomdeath.com/products/pinup-faceless-survivor).

False Messengers reuses the four original Plastic messenger miniatures. The individual entries share model coverage with the boxed
miniatures. [Released box comparison](https://www.patreon.com/FenPaints/posts/review-of-false-145122215).

The boxed-model review links the matching Plastic releases in Pinups of Death I and II and the remaining reviewed Pinups IV and V.
The individual V listings for Dragon Goblin, Manhunter, and the two Dung Beetle Dancers cite other volumes. The publisher's boxed
contents place these miniatures in V. For unreleased expansions, coverage follows the matching material and miniature identity
in the catalog and should be checked against the delivered contents. [Pinups collection contents](https://shop.kingdomdeath.com/products/pinups-of-death-1-5-bundle).

Pinup Great Game Hunter Julia, Pinup Forsaker Helen, and Pinup Architect each use one Plastic edition for Pinups of Death I and
the standalone release. The catalog also consolidates previously reviewed Plastic and PVC pairs with matching release dates or
windows and matching contents.

Mother's early variant and White Speaker Koshka's 54 mm edition are distinct from the standard releases. Keep the Gift of Death
White Speaker casting and the Lion Knight Role Survivors separate pending confirmation of their matches. The Gift of Death retailer
description identifies an alternate White Speaker, and reports of the Role Survivors mention a scale change.
[Gift of Death contents](https://www.nobleknight.com/P/2147744189/Gift-of-Death-Box-Set),
[Role Survivors release discussion](https://www.reddit.com/r/KingdomDeath/comments/1ddys89/role_survivors_not_in_the_lion_knight_box/).

Promos of Death lists the White Speaker miniature alongside the Twilight Knight. The X-mas Pinup belongs to its own Box and Naked
releases. The Forge Priest Pillar box covers the Naked Future miniature and supplies its own gameplay.
[Promos of Death contents](https://shop.kingdomdeath.com/products/preorder-promos-of-death),
[Forge Priest release comparison](https://www.patreon.com/FenPaints/posts/review-of-pillar-155754598).

The included Killennium Butcher and White Gigalion survivor entries represent miniatures. Their gameplay-bearing Box editions
can satisfy the matching survivor entries through `completedBy`.

Included Plastic monster editions follow the same parent-date convention and omit prices. Resin, Encore, Bust, and other standalone releases retain their own prices and dates. Physical Core and official expansion editions use Plastic materials, except Core's Resin edition; Sim editions have no physical material.

The painting-contest prize model remains unresolved in the cached-product audit. Sleeves and Kickstarter listings remain excluded.

The Ultimate Starting Survivor Set - Finale Edition uses the cached `products-page-2.json` listing with handle `starting-survivor-set-copy`, published on 2025-02-14. Its contents follow that listing rather than inheriting the other Ultimate bundle. The unnamed "Indomitable Survivors (6)" entry is interpreted as the six physical releases available by that date: Longclaw Lenore, Stampede Glaive Xell, Gusk Knives Grimmory, Lordsruin Titus, Greatest Gaxe Morg, and Thumping Timpani Ledla. This selection is inferred from the release chronology.

The regular Ultimate Starting Survivor Set follows the cached `lantern-year-29-bundle` listing: Core 1.6, Gambler's Chest, Frogdog, Black Knight, Flower Knight, Sunstalker, Dragon King, Slenderman, Lonely Tree, Dung Beetle Knight, Gorm, Lion Knight, White Gigalion, and Killennium Butcher. Green Knight Armor Expansion retains reviewed `kind: "box"`.

The Oblivion Mosquito monster and Armor Kit have included Plastic editions for the expansion's 2027 release window. Both use `includedOnly: true` and omit prices. The monster's separate Naked edition remains; the armor kit's duplicate Naked edition was removed because its contents match the retained Plastic edition.

Goblin Dragon is confirmed by the catalog owner as part of Abyssal Woods. Its included Plastic edition follows the expansion's 2030 release window; its distinct Naked edition retains its 2023 date and, because it is included-only, has no price. Steel Wax Armor Kit is confirmed by the catalog owner as part of Honeycomb Weaver. Its retained Plastic edition follows the expansion's 2027 release window and uses `includedOnly: true` without prices; the duplicate Naked edition was removed because its contents match Plastic.

Regional listings for a bundle share an edition when their contents and format match. Expansions of Death groups Sim, the original
physical Vol. 1, and the seven-expansion 2026 retail bundle. The listed regional offers map to 2026. Both the 2026 retail bundle and the
Ultimate Starting Survivor Set's 2026 edition include Dung Beetle Knight and Slenderman 1.7.

Vol. 1 lists the expansion boxes directly. Their components are reached through the boxes so marking a box missing also removes
the coverage it provides.

Ultimate Starting Survivor Set groups the 2023, 2025 Finale, and 2026 releases. Naked Future groups the 2017, 2019 Naked Forbidden,
2023, 2024, and 2026 releases. Indomitable Survivors Collection groups the 17-survivor set, the three-survivor 2026 set, and the eight-survivor
Sim release. Their contents and listings are scoped to the individual editions.

Naked Future 2026 and Campaigns of Death share the Dark Flower Armor Set's included Plastic edition. Its release date follows the earlier
Naked Future sale announcement.

All physical Core editions list Monster 1.3 Token Sheets directly. Core 1.5 and 1.6 also list the Additional 1.5 Token Sheet directly.
The original sheets satisfy coverage of the separately sold Monster Token Sheets 1.3 edition. Both sheets together satisfy coverage
of the 1.5 edition.
The [1.5 Update Pack install guide](https://vibrantlantern.com/downloads/KDM.1.5.Update.Pack.pdf) lists the contents of the additional sheet.

Core 1.3 and Resin boxes include the same 1.3 rulebook and share its `1-3-included` edition reference. The former `resin-included` rulebook ID is retired and must not be reused.

Resin Core lists the seven original monsters from the [first Kickstarter FAQ](https://kingdom-death-monster.backerkit.com/faq#project-faq).
The boxed Resin miniatures use included-only editions alongside the existing antlered Screaming Antelope entry. Gold Smoke Knight joined the core game in 1.5.
The six boxed Resin entries share model coverage with the corresponding standalone releases through `equivalentTo`, including First Run and Encore where cataloged.

Gameplay components are included-only and versioned by physical ruleset; Core rulebooks are separate. Legendary Card Pack I upgrades Core
gameplay and rulebooks from 1.5 to 1.6, plus gameplay from 1.3 to 1.6 for Dung Beetle Knight, Dragon King, Lonely Tree, Lion Knight,
Sunstalker, and Flower Knight. Each update requires its corresponding older content.

Gorm, Green Knight Armor, Lion God, Manhunter, Slenderman, and Spidicules share 1.3/1.6 gameplay through `equivalentTo`. No 1.7 or Sim upgrades
are inferred.

Pack I also supplies Allison the Twilight Knight, White Speaker Koshka, Holiday White Speaker Nico, Pinups of Death II, and Beyond the Wall
gameplay without prerequisites or miniatures. Their gameplay-bearing physical editions share these components. This owner-reviewed inclusion
supersedes the cached Pinups of Death II exclusion.

Boxed 1.5 and 1.6 rulebooks use the matching standalone `1-5` and `1-6` IDs. Retired duplicate included IDs must not be reused.

## Shop handles

Kingdom Death product listings use `handle`, matching the cached Shopify product handle. Build shop links as
`https://shop.kingdomdeath.com/products/` plus the handle. An item-level handle supplies the default; an edition handle overrides it.
Keep a shared default on the item and put only differing handles on editions. Normalization and updates preserve this arrangement.
Without it, only editions with their own handle have a shop link. External listings, including homebrew, retain `url`.
Shared handles identify listings; release variants still determine edition pricing and availability.

When a listing changes handle, add a reviewed mapping for the new handle to the same item and edition, with
`replaceUrl: true`. Keep the old handle mapping without that flag so historical cache and news entries still resolve
without restoring the obsolete handle. Commit these reviewed decisions in `scripts/catalog/data/shop-mappings.json`.
A different release needs its own edition. A shared listing that splits into different listings becomes edition-level handles.
Reviewed superseded preorder aliases keep those IDs with a `retired` reason in the shared mapping. They are excluded from monthly
imports; current catalog handles still own stock and purchase links. A preorder bundle is not superseded merely because its components shipped.
The exact handle `another-preorder-item-test` is an owner-confirmed internal shop test, excluded without a catalog item or ownership mapping.
The exact handle `mystery-t-shirt` is a random shirt assortment, excluded as a listing rather than a distinct collectible design.
Homebrew editions retain their manually assigned availability during shop availability refreshes.

CCG projects use digital `Digital Files` editions and `prices: [0]`. Unfinished projects keep `upcoming` without availability.

`kings-coin-prize` remains unavailable despite Shopify stock because it is a promotional prize.

The simulator keys share the current `kingdom-death-simulator-1` listing, resolved by its three individual key variants.
The older `kingdom-death-simulator` and `kingdom-death-illusionist-key` mappings remain historical aliases.
Master Dwelling Key has no First Run display qualifier; its edition ID remains unchanged.
