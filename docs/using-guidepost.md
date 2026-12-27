# Using Guidepost

### Updates

Use **Check for updates** in the menu to check manually. When Guidepost marks the menu and logs an update notification, choose the row showing **New version available** to reload.

### Offline downloads

Open the installed app while online to start the offline download. In a browser tab, choose **Site settings** and **Download for offline use** to start the same download. Settings shows the estimated size of the full library. Otherwise, Guidepost saves resources as you use them.

The download includes Hunt Events and Tracks of Death cards, the Tracks PDF, the Collection page and catalog, saved shop descriptions, recipe backgrounds, armor banners and the KD Icons reference. Live shop links still require a connection.

The button fills as files are saved. Tabs in the same browser profile share the download and show its progress. Choose **Cancel download** to stop and keep the files already saved. Guidepost waits until you choose **Resume download**, even if you reopen the installed app.

Wait for **Ready for offline use** before disconnecting. If the connection drops, reopen Guidepost online or choose **Retry download**. Guidepost reuses saved files and downloads missing or changed ones. Clearing site data or running low on device storage can remove saved files.

Choose **Remove offline downloads** in Settings to delete complete or partial downloads, even while offline. Guidepost still opens offline and keeps your saved games. The installed app won't download the full library again until you choose **Download for offline use**. Individual resources are still saved as you use them.

### Delete saved data

Export a collection backup first if you want to keep it. In **Site settings**, choose **Delete saved data…**. Both deletion options permanently clear your collections, settings, reference card draft, and Tracks of Death decks from this browser.

- **Delete data and downloads** also clears complete and partial downloads. Guidepost itself still opens offline.
- **Delete saved data only** keeps your offline downloads.
- **Cancel** closes the dialog without changing anything.

### Reference card editor

The editor saves one draft on this device, including its custom background image. Reopen the editor to resume it. If the preview fails to load, use **Retry** to load it again while keeping your edits. If a custom image can’t be restored, use **Retry** or choose a replacement. You can keep editing the card over its solid body color while the original image is unavailable.

If the draft fails to load, use **Retry loading**. The editor asks before replacing any unsaved edits. If the saved draft is unreadable, **Reset card draft** removes it after confirmation, restores the starter card, and resumes autosave. Export the current card first to keep any unsaved edits.

Use **Export card** in the editor’s menu to download an editable file, or **Import card** to open one and confirm replacing the card in the editor. If another tab saves a newer draft, this tab keeps your edits open and pauses autosave. The editor asks before you leave with unsaved edits while autosave is blocked.

In **Body appearance**, set **Body background** to **Custom** to edit the solid fill, add an image, or change the text color. Use **Body text color** to choose **Light** or **Dark** for a solid fill or background image. **Auto** chooses a text color based on the body fill. Use **Outline body text** to add a contrasting edge on busy artwork. These settings appear in the preview and exported PNG.

**Reset image position** centers the image at 100% scale and keeps its opacity. In **Body typography**, switch from **Autofit** to **Custom** to keep the fitted font size and spacing as a starting point for manual edits. Switching back restores the previous paragraph gap unless you edited it in Custom. If the preview warns about the title or subtitle, shorten the indicated field to keep the header text at full size.

Open `/kdm/edit/` to create a square card. Use **Apply template** to load an editable example. Changing any card field returns the picker to **Choose a template** while keeping your edits. If you’ve edited the card, choose **Keep my edits** to fill untouched fields, **Replace all fields** to apply the entire starter, or **Cancel** to keep the current card. In **Card header**, **Card type** applies the header artwork and preset colors. Choose **Custom** or **Custom recipe** to switch layouts while keeping your colors. It updates the subtitle when it is blank or matches the previous type. **Ribbon banner** is also in **Card header**. Changing **Card type** selects its preset watermarks. In **Header watermarks**, check any combination to layer them or clear all checkboxes for a plain header. Editing a watermark or any header color, including **Header border color**, selects the Custom option for the current layout. Open **Body appearance** to choose the background or toggle inversion, dividers, and text outline. Separate paragraphs with a blank line. Use `**bold**`, `*italics*`, `---` on its own line for a divider, and names such as `:activation:` for KD icons. Expand **Body typography** to adjust text alignment, spacing, and placement. **Save PNG** exports the current preview at 672 × 672 pixels.

Use the same inline formatting in **Subtitle** as in **Body**. Subtitle icons appear on black circles. For example, `:require: Paint required` puts the requirement icon before the text.

The [KD Icons font page](/kdm/icons/) has copyable shortcodes. Use up to two letters or numbers on custom armor and deck icons, such as `:armor-10:` or `:deck-c:`.

Choose **Crafting recipe (Dragon Slayer)** under **Apply template**. The crafting recipe options under **Card type** provide gray, gold requirement, and blue oxidized headers. Choose a crest by release under **Body background**, then edit the title, subtitle, and ingredients in **Text**.

Turn on **Invert body** to reverse the background and body text colors while keeping the header and footer colors. For light artwork, choose **Disorder** or **Injury**, then turn on **Invert body**.

### Collection

Open `/kdm/collection/` to search products, view editions, and track ownership and wishes. Entries save locally. Included rows show content coverage; product ownership is recorded separately. Stale tabs block editing and offer refresh. Offline use requires a cached catalog.

See the [collection architecture](kdm-architecture.md) for persistence and ownership rules, and the [proposed design](kdm-campaign-design.md) for future campaign and synchronization plans.

Collection links keep browsing state in the hash, for example `/kdm/collection/#/accessories?q=dice` or
`/kdm/collection/#/content?tag=monster&tag=pinup`. Categories are `content`, `accessories`, `bundles`, and `homebrew`;
`q` searches and repeated `tag` parameters require every selected tag. The default content view needs no hash.
Item links such as `/kdm/collection/#/content/woe-white-speaker` show one item, overriding search and tags.
Changing search, tags, category, or ownership filters returns to category browsing.
Controls replace the current history entry, and Back/Forward restores linked views.
Ownership and wishlist filters stay local and are not included in links.

The catalog loads in the browser and is reused on return visits within the app. Catalog and saved-collection failures have separate retry controls.

Choose **Totals currency** in Settings to convert the collection value into USD, EUR, GBP, CAD, AUD, or JPY. Individual products keep
their listed currency. Conversions use Frankfurter's ECB reference rates, cached on this device for 24 hours and refreshed when the
collection is opened or brought back into view. The rate date appears beneath the currency setting. Offline use keeps the last saved
rates; without saved rates, EUR/USD conversion uses the built-in estimate of EUR 1 = USD 1.13. Other currencies need a saved rate,
otherwise amounts stay in their original currencies. Converted totals are estimates and exclude exchange fees.

Use **Import spreadsheet** or **Export spreadsheet** in the collection menu to transfer KDM Collection Sheets or Guidepost exports.
On **KDM Miniatures**, enter your copy number in column K. Column L shows the run size, with an asterisk for estimates.
Imports preview changes and ask you to resolve ambiguous editions. Original sheets merge checked products, wishes, and copy numbers;
blank and unchecked cells leave saved values unchanged. The **KDM Simulator** tab lists individual digital releases and access keys. It excludes bundles.
You can edit its **Owned** and **Wanted** checkboxes and reimport the spreadsheet.
If the same edition is marked both **Owned** and **Wanted**, Guidepost keeps **Owned** and clears **Wanted**.
The review lists warnings before you import. Invalid checkboxes count as unchecked and invalid copy numbers count as blank.
Guidepost skips rows it cannot match to a product or edition. If two rows give different values for the same field on an edition,
Guidepost keeps the first value and skips the conflicting row. You can still import the other rows.
Files are processed in your browser without uploads.

### Hunt links

Share a hunt card using `/kdm/hunt/#/event/art/face`, for example `/kdm/hunt/#/1/fen/front`.

- Events: `0` through `99` (`0` is event 100).
- Artwork: `ccg`, `fen`, or `kekasi`.
- Face: `front`, `back`, or `reverse` for cards with a second side.

Links default to event 1, CCG artwork, and the back face, so `#/1` is enough. Opening a link leaves saved artwork preferences unchanged.
Card controls update the URL without adding browser history entries.
