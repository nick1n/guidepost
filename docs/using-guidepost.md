# Using Guidepost

[Open Guidepost](https://guidepost.gg/) in the browser where you want to keep your collection, decks, preferences, and card draft.

## Offline play and updates

While online, open **Site settings** and choose **Download for offline use**. An installed app starts the download automatically on launch. Wait for **Ready for offline use** before disconnecting.

The download includes Hunt and Tracks cards, the Tracks PDF, the Collection page and catalog, saved shop descriptions, editor artwork, and KD Icons. Live shop links still need a connection. Without a full download, Guidepost saves files as you use them. Visit Collection while online to cache its catalog before using it offline.

- **Cancel download** keeps saved files and pauses until you choose **Resume download**. After a connection failure, reconnect and choose **Retry download**.
- **Remove offline downloads** works even when you're offline. Guidepost can still open offline and keeps your saved data. Automatic downloads stay off until you start another download. Your browser may also remove files when storage runs low.
- From the menu, choose **Check for updates**, then **New version available** to reload when an update is ready.

## Collection

In [Collection](https://guidepost.gg/kdm/collection/), mark the editions you own or want. An included item can be covered by a box you own without counting as a separate purchase. If another tab changes your collection, refresh when prompted to resume editing.

**Share a view.** Copy the URL to share a [search](https://guidepost.gg/kdm/collection/#/accessories?q=dice), category, sort order, tags, or individual item. Results must match every selected tag. Ownership and wishlist filters stay private.

**Change currency.** In **Site settings**, choose **Currency** to see estimated totals in USD, EUR, GBP, CAD, AUD, or JPY. Products keep their listed prices. Guidepost uses ECB rates from Frankfurter and shows the rate date. Offline, it uses saved rates. Without them, it estimates €1 at US$1.13 and leaves other conversions in the original currencies.

### Spreadsheets

Choose **Export spreadsheet** in the Collection menu to download an editable `.xlsx` backup. **Import spreadsheet** accepts Guidepost exports, KDM Collection Sheets, and personal product lists. Guidepost processes files in your browser. Review the changes and check warnings before importing.

For a personal list, put headings in the first 20 rows, in any column order. Use **Name**, **Product**, **Item**, or **Model** for the product name.

- On a mixed sheet, use **Status** with Owned or Wanted, or separate **Owned** and **Wishlist** columns with checkboxes, yes/no, or 1/0. Blank and unchecked cells leave your collection unchanged. Ownership wins if you mark both.
- For separate lists, name the tabs **Own** or **Owned** and **Wishlist** or **Want List**. A plain list of names in column A works too. Guidepost also recognizes a leading priority column before the names. Meh, Want, and Need count as wanted on a wishlist. Priorities on an ownership tab are ignored.

Guidepost matches names and Kingdom Death shop links across each row. Use an **Edition** column to specify a release. When several editions match, Guidepost preselects Encore if available. Shared simulator links default to Core Sim. You can change these selections before importing. Rows with conflicting names and links or unknown editions appear in the warnings.

For Guidepost exports, keep each heading with its column and move whole rows, including hidden cells. You can rename tabs, reorder columns, and add notes. Removing a row or tab leaves its products unchanged in your collection.

If the hidden product data is deleted, Guidepost matches visible names, materials, and releases against the current catalog. It can recover checked products, wishes, and visible copy numbers. Review the warnings and any edition choices. Unchecked boxes on recovered rows leave your collection unchanged. Keep the hidden data to preserve missing models and distinguish separate purchases from models supplied by a set.

- On **KDM Miniatures**, enter your copy number under **Copy #** (column K in a fresh export). **FR #** shows run size, with an asterisk for estimates.
- On **KDM Simulator**, edit **Owned** and **Wanted** for individual releases and access keys. Owned takes priority if both are checked for an edition.
- Original KDM sheets merge checked entries and copy numbers. Blank and unchecked cells leave saved values alone. In a Guidepost export, unchecking a model supplied by a set can mark it missing.
- Invalid checkboxes count as unchecked and invalid copy numbers as blank. Guidepost skips unmatched rows and later rows that conflict with an earlier one.

## Hunt Events and Tracks of Death

In [Hunt Events](https://guidepost.gg/kdm/hunt/), choose an event, artwork, and face, then copy the URL. [Event 1 with Fen artwork](https://guidepost.gg/kdm/hunt/#/1/fen/front) opens face up without changing the recipient's saved artwork. Use `0` for event 100.

[Tracks of Death](https://guidepost.gg/kdm/tracks/) saves three decks for one settlement. Choose packs in Settings, select a deck, and tap **Draw**. Tap the card to reveal it. Drawing again before revealing skips that event.

Choose **Resolve** when prompted to record an outcome. **Undo** reverses the last action for that deck. The card index lets you look up an event without drawing it. **Export tracker sheets** makes a printable PDF, which cannot be imported. See [deck rules and controls](tracks-of-death.md) for details.

## Reference card editor

1. Open the [editor](https://guidepost.gg/kdm/edit/) and choose **Apply template**. **Keep my edits** fills untouched fields. **Replace all fields** starts over with the template.
2. Choose **Card type** for the header artwork and colors. For a recipe, apply **Crafting recipe (Dragon Slayer)**, choose a crest under **Body background**, and edit the title, subtitle, and ingredients in **Text**.
3. Use `**bold**`, `*italics*`, and [KD Icons](https://guidepost.gg/kdm/icons/) such as `:activation:` or `:armor-10:` in the body or subtitle. In the body, leave a blank line between paragraphs or put `---` on its own line for a divider.
4. In **Body appearance**, choose **Custom** under **Body background** to set a solid fill or add an image. Set **Body text color** to **Light** or **Dark** to suit the artwork. **Auto** uses the fill color to choose the text color. **Outline body text** helps on busy artwork.
5. Under **Body typography**, switch **Text size preset** from **Autofit** to **Custom** to start with the fitted size and spacing, then adjust them by hand.

### Save and share

**Save PNG** downloads the 672 × 672 preview. **Copy image** puts it on the clipboard.

**Share link** uses Paper in place of custom backgrounds. Opening a shared card preserves your local draft until you edit the shared card. Use **Export card** and **Import card** for an editable JSON file that includes your custom image.

### Recover a draft

The editor autosaves one draft. If another tab saves a newer version, autosave pauses and your edits stay open. Use **Export card** before reloading.

- If the preview or a custom image fails to load, choose **Retry** to keep your edits. If the image still fails, choose a replacement or continue editing over the solid fill.
- If the draft fails to load, export any unsaved edits before choosing **Retry loading**. Confirming the action lets the saved draft replace your current edits.
- If the saved draft is unreadable, the editor offers **Reset card draft**. Export any unsaved edits first. Confirming the reset deletes the saved draft, restores the starter card, and resumes autosave.

## Back up or transfer data

Before changing devices or clearing site data, use **Export spreadsheet** for your collection and **Export card** for your draft. Import those files in the new browser. The Tracks PDF is for printing. You can't restore deck state or settings from these files.

## Delete saved data

In **Site settings**, **Delete saved data…** permanently clears this browser's collections, settings, card draft, and Tracks decks. Choose **Delete saved data only** to keep offline files or **Delete data and downloads** to remove them too. Guidepost itself can still open offline.
