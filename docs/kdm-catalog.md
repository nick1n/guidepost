# KDM catalog guide

Use [catalog workflows](catalog-workflows.md) to stage and validate changes. Product facts live in [data.json](../static/kdm/catalog/data.json) and follow [data.schema.json](../static/kdm/catalog/data.schema.json).

## Product, content, and ownership

- Keep item IDs and edition IDs permanent. Explicit edition IDs are lowercase kebab-case and unique within their item. Never reuse retired IDs. Products without explicit editions use the synthetic ID `item` or `bundle`. Keep established product prefixes. Retired IDs include the Core rulebook's `resin-included` and duplicate boxed 1.5 and 1.6 IDs.
- Preserve reviewed kinds. Gameplay-bearing models use `box`, all-Beta items use `beta`, and items mixing Beta and non-Beta releases use `box`. Named boxed collections are sets. Couples and grouped expansion miniatures are models. Packaging alone does not establish a Box edition or White Box classification.
- Use the schema's edition labels. Matching models, busts, and painter's scale releases share an item, with qualifiers such as `Bust: First Run` on editions. Keep distinct sculpts, remasters, and themes separate. Content items use Naked as an edition label and keep the original shop title as an alias. Naked bundles keep their titles and ID prefixes.
- Explicit editions specify `format: "physical"` or `"digital"`. Add `simulator: true` only for Sim entitlements. Sim editions have no model size or physical material. Physical editions may inherit the item's size. Record known materials. Official physical core and expansion boxes use Plastic, with Resin Core as the exception.
- Use `releaseDate` for exact dates (`YYYY-MM-DD`) and `releaseWindow` for imprecise dates (e.g. `YYYY Qn`). Future boxes use `Preorder` and Plastic, and their items keep `upcoming`. Prefer the public shop launch for expansions documented only by month. Restocks can change publication dates. Prefer an earlier known release or the reviewed creation-date fallback when the creation year is at least one year earlier. Undated Encore editions without a window inherit First Run's date, then Deathgrey's if needed.
- Gameplay defaults to false. Store true at item level and override only differing editions. Keep `gameplayContent` and notes on items. Review Beta gameplay per release before adding `beta: true`. Prototype tags alone do not establish gameplay. A content item tagged `gameplay` needs a gameplay-bearing release. A gameplay-bearing item tagged `beta` needs a Beta edition.
- Record aliases without case or punctuation duplicates. Preserve reviewed monster roles and family tags, including both Dragon King and Tyrant for Tyrant. Related shirts and dice keep family tags and omit `monster`.
- List dependencies beyond core and its contents in `requires` and omit empty arrays. Keep optional, partial, and campaign-specific restrictions in notes.

Use item-level `includes` for shared canonical content. Child `editionId` selects a release on the child, and `parentEditionIds` scopes an inclusion to specific parent releases. Sim references need explicit parent editions, including physical keys that grant digital access. Scope physical contents to physical editions. Nest components through the boxes supplying them so coverage follows the box. Use `shortLabel` only when the parent makes part of the canonical name redundant.

A simple product can represent its own contents. Add child items only for separately cataloged products or reviewed components. Mark confirmed non-sale editions `includedOnly: true` and omit `prices`. Shop matching skips them. Use the `included-only` category when every edition is included-only. Mixed items retain their category. Edition labels may repeat.

Consolidate releases only when sculpt, scale, contents, and dates establish the same release. Keep the standalone ID where one exists and update catalog and workbook references. Use `equivalentTo` for matching coverage across distinct releases, and `completedBy` when a gameplay box satisfies a model-only release. Keep regional listings together when their contents and format match. Re-review before changing bundle contents. See [ownership and coverage](kdm-architecture.md#product-ownership-and-content-coverage) for acquisition commands.

### Physical edition details

- `artCards` records `lg` (6 x 4 inches), `sm` (5.75 x 3.5 inches), or both for each physical release. Preserve workbook checkboxes and show the union of sizes for shared rows. Without measurements, a large matte art print, large print, or large art card supports `lg`. A character art card supports `sm`. Check both independently. Generic cards, certificates, and prints leave the size unknown.
- Use `numbered: true` for First Run and Deathgrey, including busts and painter's scale, unless documented otherwise. Other editions require evidence of a numbered certificate or collector card. Production limits alone belong in notes. Deathgrey's “1st production run” is distinct from First Run.
- `runSize` is the total after “of” on the matching numbered release. For unverified totals, use the owner-approved estimate of 250 for busts or the unique most frequent confirmed total among numbered physical editions with the same release label. Mark estimates `runSizeUnconfirmed: true` and remove the flag upon confirmation. Leave ties and missing peer totals open. Preserve release-specific owner decisions.
- Use `scales` for confirmed `mini`, `tiny`, `small`, `medium`, `large`, or `xl` (painter's scale). Item marks apply to all editions, and edition values add release-specific marks. Use edition fields alone when releases differ. Require explicit painter's scale wording or owner confirmation. Dimensions, base diameter, and tags alone do not establish scale.

### Pricing and availability

- Store prices in integer cents. Keep distinct observed selling and compare-at values in ascending order, including earlier prices. Omit unknown prices and use `[0]` for a known zero. Item-level `price` applies only to synthetic editions. If a synthetic release has both selling and compare-at prices, review an explicit edition and update shop and workbook mappings.
- For bundle comparisons, an unpriced edition may use `priceFrom` to reference a standalone edition on the same item with its own `prices` and matching format and simulator status. The target must be sold separately and have no `priceFrom`. The price is used only for comparison. Matching labels, materials, or coverage do not establish a price.
- [Availability refresh](catalog-workflows.md#refresh-availability-or-fill-editions) uses current listings in the complete shop snapshot. Store `available: true` when a matching variant or warehouse is available. Otherwise default to false. `shop` records `in-stock`, `out-of-stock`, or `missing` on editions or items without editions, and `shopUpdated` records the refresh date. Missing evidence displays as unknown stock. The `in-stock` tag follows recorded shop states. Clear affected shop and availability fields after changing a listing manually.

### Ordering and validation

Catalog data and master tags share item order. Content lists core, expansions by release date, then other items alphabetically. Homebrew lists CCG first. Accessories group Other, Comics, Dice, and Shirts, sorting by display name. Other alphabetical groups use `sortKey ?? itemId`. Ties use item ID. Optional `sortKey` is lowercase kebab-case. Editions put Sim first, then use dates or windows from oldest to newest, undated last, with the established label order for ties.

Item fields are alphabetical. Editions start with `id` and `label`, and inclusion objects start with `item`, followed by alphabetical fields. Run `pnpm catalog:validate` to check references, cycles, dates, normalization, ordering, and shop-description links. For description mismatches after a handle edit, [resync descriptions](catalog-workflows.md#publish-shop-descriptions).

## Workbook mapping

Share included-only and standalone models' rows only when material, scale, and identity match. Keep named variants separate and request a selection for ambiguous material or runs. Export model titles without Box. Deathgrey uses the First Run column and explicit Encore uses the Encore column. Preserve M, N, and O alternatives and keep personal values scoped to their source row. See the [workbook workflow](catalog-workflows.md#workbook-map).

## Item notes and review decisions

Item notes describe contents, sculpts, packaging, and production. Keep evidence and maintenance decisions in this guide or local reports.

### Reviewed release dates

- Use the 2015-11-23 Shopify creation date for the Naked Dragon King, Gorment, and Spider Silk armor kits. The 2025 Dragon King and Gorment publication dates reflect listing updates. Keep Black Friday 2015 on Dragon King and Gorment. The standalone Gorm kit was merged into Gorment.
- Use the 2022-06-27 creation date for the standalone Pinup Ramette and Nightmare Ram Armor box. Its later publication reflects a restock, and both models keep their earlier Pinups of Death IV dates.
- Shadow Box - Holy Lands' undated Encore inherits the 2026-04-01 First Run announcement. The King's Coin prize uses the 2023-01-30 Shopify creation date because its publication came later.
- Promos of Death uses a tentative 2027 release window. Dark Flower Armor Set's included Plastic edition uses the earlier Naked Future sale announcement and is shared by Naked Future 2026 and Campaigns of Death.

### Release and content matches

- Group Morgan's bust with Morgan the Savior and White Speaker's painter's scale with White Speaker Koshka. Keep Senior Death High Allister and Thief Variant separate.
- Fade's 2016 and Percival's 2024 releases use `promo` under `pillar-fade` and `pillar-percival`. The `box` IDs refer to 2025. Fade's promo has gameplay, and Percival's resin releases remain model-only. The historical `percival-1` listing maps to `promo`. Grouping alone establishes no equivalence.
- Easter Apotheosis reworks the male sculpt. Keep Female, Pinup, and May 2026 Apotheosis separate. Death High Intimacy Couple and the Necromancer Boss archival remaster are standard scale.
- The 19 reviewed Naked/Plastic armor-kit pairs share releases. Keep the sold Naked edition when present, otherwise keep Plastic. Lantern, Leather, and Screaming Naked kits match their namesake kits and keep the earlier release dates. Resin stays separate. Included-only parts use reviewed parent dates or windows. Apply this rule only to confirmed matches.
- The owner confirmed Goblin Dragon in Abyssal Woods and Steel Wax Armor Kit in Honeycomb Weaver. Keep distinct Naked releases for Goblin Dragon and Oblivion Mosquito, but consolidate the matching Steel Wax and Mosquito armor kits. Recheck unreleased matches against delivered contents.
- The cached Screaming God Expansion description confirms that Parasite Queen and Screaming God are included components without standalone releases or prices.
- Use the publisher's boxed contents for reviewed Pinups of Death links. The boxed V contents take precedence over conflicting individual listings for Dragon Goblin, Manhunter, and the two Dung Beetle Dancers. False Messengers shares the four original Plastic messengers. [Pinups collection contents](https://shop.kingdomdeath.com/products/pinups-of-death-1-5-bundle), [False Messengers comparison](https://www.patreon.com/FenPaints/posts/review-of-false-145122215).
- The publisher links [Pinup Apotheosis](https://shop.kingdomdeath.com/products/pinup-apotheosis-1), [Pinup Scout of Death](https://shop.kingdomdeath.com/products/pinup-scout-of-death), and [Pinup Faceless Survivor](https://shop.kingdomdeath.com/products/pinup-faceless-survivor) to the boxed sculpts.
- [Promos of Death](https://shop.kingdomdeath.com/products/preorder-promos-of-death) includes White Speaker and Twilight Knight. X-mas Pinup has separate releases. The [Forge Priest Pillar box](https://www.patreon.com/FenPaints/posts/review-of-pillar-155754598) covers the Naked Future model and adds gameplay.
- Keep Mother's early variant and White Speaker Koshka's 54 mm edition separate from their standard releases. Keep the Gift of Death White Speaker and Lion Knight Role Survivors separate pending confirmation. The retailer identifies an alternate White Speaker casting, and reports of the Role Survivors mention a scale change. [Gift of Death contents](https://www.nobleknight.com/P/2147744189/Gift-of-Death-Box-Set), [Role Survivors discussion](https://www.reddit.com/r/KingdomDeath/comments/1ddys89/role_survivors_not_in_the_lion_knight_box/).
- Ultimate Starting Survivor Set Finale follows the cached `starting-survivor-set-copy` listing in `products-page-2.json`. Its unnamed “Indomitable Survivors (6)” is inferred from the six physical releases available by its 2025-02-14 announcement. The regular set follows `lantern-year-29-bundle`. The 2025 Vignette of Death Collection is fixed to its three physical vignettes.
- Resin Core includes the [seven original monsters](https://kingdom-death-monster.backerkit.com/faq#project-faq). Gold Smoke Knight joined in 1.5.
- Core 1.3 and Resin share the 1.3 rulebook. Boxed 1.5 and 1.6 rulebooks share the matching standalone IDs. Every physical core contains the 1.3 token sheets. Core 1.5 and 1.6 also contain the additional 1.5 sheet, which together with the originals satisfies the standalone 1.5 sheets. [1.5 Update Pack install guide](https://vibrantlantern.com/downloads/KDM.1.5.Update.Pack.pdf).
- Legendary Card Pack I upgrades Core gameplay and rulebooks from 1.5 to 1.6 and 1.3 gameplay to 1.6 for Dung Beetle Knight, Dragon King, Lonely Tree, Lion Knight, Sunstalker, and Flower Knight. Do not infer 1.7 or Sim upgrades. Each upgrade requires its matching older content. Gorm, Green Knight Armor, Lion God, Manhunter, Slenderman, and Spidicules use `equivalentTo` for 1.3/1.6 gameplay. Pack I's reviewed promo gameplay needs no prerequisites and supplies no miniatures. The Pinups of Death II inclusion supersedes the cached exclusion.
- The three Sim keys share the `kingdom-death-simulator` item and the `kingdom-death-simulator-1` listing. Each includes Core Sim. Master Dwelling also includes released Monster expansions, vignettes, and the first four Wanderers in Sim. Add eligible future releases explicitly at review.
- Preserve the user-authorized $7 Lunar Aya Sim estimate, the confirmed 200-copy 2021 Deathgrey Black Friday Ninja - Variant, and the 50-copy Deathmas Apotheosis (2023) estimate with 46 copies reported.
- CCG projects use digital `Digital Files` editions with `prices: [0]`. Unfinished projects keep `upcoming` and omit availability. The King's Coin prize stays unavailable despite Shopify stock. Its zero price differs from the original's unknown MSRP. Exclude sleeves and Kickstarter listings. The painting-contest prize model is unresolved.

## Shop handles

Kingdom Death listings use the cached Shopify `handle` under `https://shop.kingdomdeath.com/products/`. Put shared defaults on items and differing handles on editions. External listings use `edition.url ?? item.url`. Omit variant selectors. Use a preorder handle when it is the current listing and retain temporary URLs as announcement evidence.

For a replacement listing, map the new handle to the same stable ID with `replaceUrl: true` and preserve the old mapping without that flag. Mark reviewed superseded listings with a `retired` reason. Distinct releases need separate editions. Keep unreplaced or ambiguous preorders active even after individual components ship. The internal test `another-preorder-item-test` and assortment `mystery-t-shirt` are excluded. See [mapping instructions](catalog-workflows.md).
