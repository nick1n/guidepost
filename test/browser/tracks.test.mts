import events from "#lib/kdm/tracks/data/cards.json" with { type: "json" };
import catalog from "#static/kdm/catalog/data.json" with { type: "json" };
import { runBrowser } from "./support/harness.mts";

await runBrowser(
  { name: "tracks", diagnostics: "JSON.stringify({url:location.href,text:document.body.innerText})" },
  async ({ base, send, reload, evaluate, waitFor, activate, activateMenuButton, menuButton, assert, key, settle }) => {
    const drawer = "document.querySelector('dialog[data-swipe-ignore]')";
    const optionLabel = (suffix: string) =>
      evaluate<string>(
        `${drawer}.querySelector('input[id$="-${suffix}"]').labels[0].querySelector('.inline-copy').firstChild.textContent.trim()`,
      );
    const shared = ["devil-satan", "bravado-beta", "gregalope-ce"].map((suffix) => `${drawer}.querySelector('input[id$="-${suffix}"]')`);
    const descriptions = () =>
      evaluate<string[]>(
        `[${shared.join(",")}].map(input => document.getElementById(input.getAttribute('aria-describedby')).textContent.trim())`,
      );
    const pack = (index: number) => `${drawer}.querySelector('input[id$="-pack${index}"]')`;
    const choose = async (index: number) => {
      const input = pack(index);
      await waitFor(`${input} && !${input}.matches(':disabled')`);
      await evaluate(`${input}.click()`);
    };
    const openMenu = async () => {
      // The stacked decks can push the menu trigger below a short viewport.
      await evaluate("document.querySelector('[data-menu-trigger]').scrollIntoView({ block: 'nearest', behavior: 'instant' })");
      await activate("Open menu");
      await waitFor(`${drawer}?.open`);
    };

    await send("Page.navigate", { url: new URL("/kdm/hunt/#/99", base).href });
    await waitFor("location.hash === '#/99' && document.querySelector('button.card')");
    await openMenu();
    assert(
      await evaluate(`!!${menuButton("Hunt event settings")} && !${drawer}.innerText.includes("Tracks of Death")`),
      "Hunt Events offers only its own settings shortcut",
    );
    await activateMenuButton("Site settings");
    await waitFor(`${drawer}.querySelector('.preferences')`);
    assert(await evaluate(`!${drawer}.querySelector('select[id$="-option"]')`), "General settings omit hunt artwork controls");
    await activate("Back to menu");
    await activateMenuButton("Hunt event settings");
    await waitFor(`${drawer}.querySelector('select[id$="-option"]')`);
    assert(
      (await optionLabel("bravado-beta")) === catalog.content["great-game-hunter-bravado"].name,
      "Hunt settings show the catalog name for Bravado",
    );
    const standardDetails = await descriptions();
    assert(standardDetails[0] === "Test of Courage (replaces 85)", "Standard Hunt omits the Tracks pack requirement");
    assert(standardDetails.every(Boolean), "Each hunt expansion describes its replacement event");
    assert(await evaluate("location.hash === '#/99'"), "Hunt settings preserve the event link");
    await send("Page.navigate", { url: new URL("/kdm/tracks/", base).href });
    await waitFor("document.querySelector('button.deck:enabled')");
    await openMenu();
    assert(
      await evaluate(`!${drawer}.innerText.includes("Hunt Events") && !${drawer}.innerText.includes("Hunt event settings")`),
      "Tracks has no Hunt Events switcher or shortcut",
    );
    await activateMenuButton("Tracks of Death settings");
    await waitFor(`${pack(4)} && !${pack(4)}.matches(':disabled')`);
    assert(
      await evaluate(`!${pack(1)}.checked && !${pack(1)}.matches(':disabled') && !${pack(4)}.checked`),
      "Pack 1 and Pack 4 default off",
    );

    assert(
      (await optionLabel("bravado-beta")) === catalog.content["great-game-hunter-bravado"].name,
      "Tracks uses the same catalog name for Bravado",
    );
    assert(
      (await optionLabel("wall")) === [catalog.content["before-the-wall"].name, catalog.content["beyond-the-wall"].name].join(" + "),
      "Combined promos show both catalog names",
    );
    assert(
      (await optionLabel("gregalope-ce")) === catalog.homebrew["ccg-community-edition"].name,
      "Gregalope uses its homebrew catalog name",
    );
    const trackDetails = await descriptions();
    assert(trackDetails[0] === "Test of Courage (Pack 4, replaces 85)", "Tracks keeps the Pack 4 requirement");
    assert(
      trackDetails.slice(1).every((detail, i) => detail === standardDetails[i + 1]),
      "Other replacement details match",
    );
    const apply = menuButton("Apply");
    const cancelChanges = menuButton("Cancel changes");
    assert(await evaluate(`${apply}.disabled && ${cancelChanges}.disabled`), "Unchanged settings cannot be applied or cancelled");
    await choose(3);
    assert((await descriptions())[1].includes("adds the Great Game Crossbow option to 78A"), "Pack 3 previews the Bravado option on 78A");
    await choose(3);
    assert((await descriptions())[1] === trackDetails[1], "Disabling Pack 3 restores Bravado's base replacement description");
    await choose(1);
    await waitFor(`!${apply}.disabled && !${cancelChanges}.disabled`);
    await choose(1);
    await waitFor(`${apply}.disabled && ${cancelChanges}.disabled`);
    assert(await evaluate(`!${pack(1)}.checked`), "Returning a pack to its saved value clears the pending changes");

    const flowerKnight = `${drawer}.querySelector('input[id$="-expansion-flower-knight"]')`;
    assert(await evaluate(`!${flowerKnight}.closest("details").open`), "Expansions start collapsed");
    const markOwned = menuButton("Mark owned items");
    await waitFor(`${markOwned} && !${markOwned}.disabled`);
    assert(
      await evaluate(`!${markOwned}.closest('details') && ${markOwned}.getClientRects().length > 0`),
      "Mark owned items is visible with all sections closed",
    );
    await activateMenuButton("Mark owned items");
    assert(await evaluate(`${apply}.disabled && ${cancelChanges}.disabled`), "Marking items with none owned leaves settings unchanged");
    await evaluate(`${flowerKnight}.closest("details").querySelector("summary").click()`);
    assert(await evaluate(`${flowerKnight}.closest("details").open`), "Expansions can be opened");

    await choose(1);
    assert(await evaluate(`${pack(1)}.checked`), "Pack 1 can be checked");
    await evaluate(`${flowerKnight}.click()`);
    await choose(2);
    assert(await evaluate(`${pack(2)}.checked && ${flowerKnight}.checked`), "Pack 2 uses the selected expansion");
    await choose(2);
    assert(await evaluate(`!${pack(2)}.checked && ${flowerKnight}.checked`), "Disabling Pack 2 preserves the expansion selection");
    const gorm = `${drawer}.querySelector('input[id$="-expansion-gorm"]')`;
    await evaluate(`${gorm}.click()`);
    const objectOfDesire = `${drawer}.querySelector('input[id$="-object-of-desire"]')`;
    await evaluate(`${objectOfDesire}.click()`);
    assert(await evaluate(`${objectOfDesire}.checked`), "Object of Desire can be enabled");
    assert(await evaluate(`!${drawer}.querySelector('[id$="-object-of-desire-deck"]')`), "Enabling Object of Desire keeps its deck fixed");
    const allPromos = `${drawer}.querySelector('input[aria-label="Select all: Promo/CE Events"]')`;
    const gregalope = shared[2];
    const promoGroup = `${gregalope}.closest("details")`;
    await waitFor(`${allPromos} && !${allPromos}.disabled`);
    await evaluate(`${allPromos}.click()`);
    await waitFor(`${promoGroup}.querySelector('summary').textContent.includes("8 selected")`);
    assert(await evaluate(`${promoGroup}.querySelectorAll("input:checked").length === 8`), "Select all includes all eight promo controls");
    await evaluate(`${allPromos}.click()`);
    await waitFor(`${promoGroup}.querySelector('summary').textContent.includes("0 selected")`);
    for (const input of shared) await evaluate(`${input}.click()`);
    await waitFor(`${allPromos}.indeterminate && ${gregalope}.checked`);
    await choose(4);
    await activateMenuButton("Apply");
    await waitFor(`${drawer}.innerText.includes('Deck settings saved.')`);
    await evaluate(`${flowerKnight}.click()`);
    await waitFor(`!${apply}.disabled && !${cancelChanges}.disabled`);
    await evaluate(`${flowerKnight}.click()`);
    await waitFor(`${apply}.disabled && ${cancelChanges}.disabled`);
    assert(
      await evaluate(`${flowerKnight}.checked && ${gorm}.checked`),
      "Reselecting expansions in a different order clears pending changes",
    );
    await activate("Back to menu");
    await activate("Close menu");
    await waitFor(`!${drawer}.open`);

    await send("Page.navigate", { url: new URL("/kdm/hunt/", base).href });
    await waitFor("document.querySelector('button.card')");
    await openMenu();
    await activateMenuButton("Hunt event settings");
    await waitFor(`[${shared.join(",")}].every(input => input?.checked && !input.disabled)`);
    assert(true, "Standard Hunt shares all three Tracks selections after reload");
    for (const input of shared) await evaluate(`${input}.click()`);
    await activate("Back to menu");
    await activate("Close menu");
    await waitFor(`!${drawer}.open`);

    await send("Page.navigate", { url: base.href });
    await waitFor("document.querySelector('.landing.is-ready')");
    const tracksLink = "document.querySelector('a[href*=\"/kdm/tracks\"]')";
    assert(await evaluate(`${tracksLink}?.textContent.includes('Tracks of Death')`), "The homepage lists Tracks of Death");
    await evaluate(`${tracksLink}.click()`);
    await waitFor("location.pathname === '/kdm/tracks/' && !location.hash && document.querySelector('button.deck:not(:disabled)')");

    await openMenu();
    await activateMenuButton("Tracks of Death settings");
    await waitFor(`${pack(4)}?.checked`);
    await waitFor(`[${shared.join(",")}].every(input => input && !input.checked && !input.disabled)`);
    assert(true, "Turning off all three in Standard Hunt updates Tracks");
    assert(await evaluate(`${pack(1)}.checked && ${pack(4)}.checked`), "Pack 1 and Pack 4 choices persist through reload");
    assert(await evaluate(`${objectOfDesire}.checked`), "Object of Desire stays enabled through reload");
    await waitFor(`(() => {
      const back = document.querySelector('button[aria-label="Back to menu"]');
      if (!back) return false;
      const { x, y, width, height } = back.getBoundingClientRect();
      return back.contains(document.elementFromPoint(x + width / 2, y + height / 2));
    })()`);
    await activate("Back to menu");
    await activate("Close menu");
    await waitFor(`!${drawer}.open`);

    await evaluate("document.querySelector('button.deck[data-track=path]').click()");
    await activate("Draw from The Beaten Path");
    await activate("Face-down card. Flip card");
    await waitFor("location.hash.startsWith('#/')");
    const drawHash = await evaluate<string>("location.hash");
    const cardLabel = "document.querySelector('.drawn button.card.front-facing')?.getAttribute('aria-label')";
    const deckLabel = `document.querySelector('button[aria-label^="Select deck, The Beaten Path,"]')?.getAttribute('aria-label')`;
    await waitFor(`${cardLabel} && ${deckLabel}`);
    const drawnCard = await evaluate<string>(cardLabel);
    const deckCount = await evaluate<string>(deckLabel);
    await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }] });
    await key("?", "Slash", 191);
    await waitFor("document.querySelector('dialog[open] input[value=guide]:checked')");
    await settle("dialog[open]");
    assert(await evaluate("document.activeElement.matches('input[value=guide]')"), "Question mark focuses the Guide tab");
    await evaluate(`(() => {
      const sheet = document.querySelector('dialog[open] .sheet');
      const { width, height } = sheet.getBoundingClientRect();
      window.guideExit = new Promise(resolve => {
        sheet.addEventListener("transitionrun", () => {
          const rect = sheet.getBoundingClientRect();
          resolve(Math.abs(rect.width - width) < 1 && Math.abs(rect.height - height) < 1 &&
            !!sheet.querySelector('input[value=guide]:checked'));
        }, { once: true });
      });
    })()`);
    await key("Escape", "Escape", 27);
    await waitFor("!document.querySelector('dialog[open]')");
    assert(await evaluate("window.guideExit"), "The guide keeps its contents and size while sliding out");
    await key("/", "Slash", 191);
    const recent = "document.querySelector('dialog[open] input[value=recent]')";
    await waitFor(recent);
    await settle("dialog[open]");
    const search = "document.querySelector('dialog[open] [data-card-index-search]')";
    const hintKey = `document.getElementById(${search}.getAttribute('aria-describedby')).querySelector('kbd')`;
    assert(await evaluate(`${hintKey}.checkVisibility() && ${hintKey}.textContent === '/'`), "Empty search shows the slash shortcut");
    await send("Input.insertText", { text: "zzzzzz" });
    await waitFor("document.querySelector('dialog[open]').innerText.includes('No events match.')");
    assert(await evaluate(`!${hintKey}.checkVisibility()`), "Typing hides the shortcut behind the clear button");
    await key("Enter");
    assert(await evaluate(`document.activeElement === ${search}`), "Enter with no matches keeps search focused");
    await activate("Clear search text");
    await send("Input.dispatchKeyEvent", { type: "keyDown", key: "t", code: "KeyT", text: "t", windowsVirtualKeyCode: 84 });
    await send("Input.dispatchKeyEvent", { type: "keyUp", key: "t", code: "KeyT", windowsVirtualKeyCode: 84 });
    await waitFor(`${search}.value === "t"`);
    await activate("Clear search text");
    await send("Input.insertText", { text: "lantern" });
    await waitFor(`${search}.value === "lantern"`);
    for (const tab of ["cards", "recent", "guide"]) {
      const input = `document.querySelector('dialog[open] input[value=${tab}]')`;
      await evaluate(`${input}.click(); ${input}.focus()`);
      await settle("dialog[open]");
      await send("Input.dispatchKeyEvent", { type: "keyDown", key: "/", code: "Slash", text: "/", windowsVirtualKeyCode: 191 });
      await send("Input.dispatchKeyEvent", { type: "keyUp", key: "/", code: "Slash", windowsVirtualKeyCode: 191 });
      await waitFor(`${search} && document.activeElement === ${search}`);
      assert(await evaluate(`${search}.value === "lantern"`), `Slash from ${tab} focuses search and preserves its text`);
    }
    await settle("dialog[open]");
    const firstMatch = await evaluate(`document.querySelector('dialog[open] [aria-label="Matching cards"] strong').textContent`);
    await key("Enter");
    await waitFor("document.querySelector('dialog[open] h2')?.textContent.trim() === 'Edit card'");
    assert(
      (await evaluate("document.querySelector('dialog[open] .summary h3').textContent")) === firstMatch,
      "Enter opens the first visible search result",
    );
    const back = `document.querySelector('dialog[open] footer button[aria-keyshortcuts="B"]')`;
    assert(await evaluate(`document.activeElement === ${back}`), "Editing a match moves focus to Back");
    const hint = `getComputedStyle(${back}.querySelector('.letter')).textDecorationLine`;
    for (const [modifier, modifiers, code] of [
      ["Control", 2, 17],
      ["Alt", 1, 18],
    ] as const) {
      const info = { key: modifier, code: modifier + "Left", windowsVirtualKeyCode: code };
      await send("Input.dispatchKeyEvent", { ...info, type: "keyDown", modifiers });
      await waitFor(`${hint} === "underline"`);
      await send("Input.dispatchKeyEvent", { ...info, type: "keyUp" });
      await waitFor(`${hint} === "none"`);
    }
    await key("b", "KeyB", 66);
    await waitFor(`${search}?.value === "lantern" && ${search}.checkVisibility()`);
    assert(await evaluate(`document.activeElement === ${search}`), "Back restores focus to search");
    const results = "document.querySelectorAll('dialog[open] [aria-label=\"Matching cards\"] button')";
    const firstFrame = await evaluate<number>(`new Promise(resolve => {
      document.querySelector('dialog[open] [aria-label="Clear search text"]').click();
      requestAnimationFrame(() => resolve(${results}.length));
    })`);
    assert(firstFrame > 0 && firstFrame < events.cards.length, "Clearing search shows results before mounting the whole index");
    await waitFor(`${results}.length === ${events.cards.length}`);
    await waitFor(`${search}.value === "" && document.activeElement === ${search}`);
    assert(
      !(await evaluate(`document.querySelector('dialog[open] [aria-label="Clear search text"]')`)),
      "Clearing hides the search button",
    );
    const tabPosition = `(() => {
      const { x, y } = ${recent}.closest("label").getBoundingClientRect();
      return JSON.stringify([x, y]);
    })()`;
    const initialPosition = await evaluate(tabPosition);
    const center = await evaluate<{ x: number; y: number }>(`(() => {
      const { x, y, width, height } = document.querySelector('dialog[open] [aria-label="Matching cards"] button').getBoundingClientRect();
      return { x: x + width / 2, y: y + height / 2 };
    })()`);
    const startSwipe = () => send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [center] });
    const dragIndex = (dx: number) =>
      send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: center.x + dx, y: center.y }] });
    const release = () => send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    const listLeft = `document.querySelector('dialog[open] [aria-label="Matching cards"]').getBoundingClientRect().left`;
    const initialLeft = await evaluate<number>(listLeft);
    await startSwipe();
    await dragIndex(-15);
    assert((await evaluate(listLeft)) === initialLeft, "Small movements leave the card list still");
    await dragIndex(-60);
    await waitFor(`Math.abs(${listLeft} - ${initialLeft - 60}) < 1`);
    assert(
      await evaluate(`!${recent}.checked && document.querySelector('[aria-label="Recent draws"]')?.closest('[inert]') != null`),
      "Dragging previews the Hunt log without selecting it",
    );
    await release();
    await settle("dialog[open]");
    assert((await evaluate(listLeft)) === initialLeft, "A short swipe returns the list to its starting position");
    await startSwipe();
    await dragIndex(-100);
    await release();
    await waitFor(`${recent}.checked`);
    await startSwipe();
    await dragIndex(100);
    await release();
    await waitFor("document.querySelector('dialog[open] input[value=cards]:checked')");
    await settle("dialog[open]");
    assert(await evaluate("!document.querySelector('[aria-label=\"Recent draws\"]')"), "The previous list leaves after the slide");
    assert((await evaluate(tabPosition)) === initialPosition, "Swiping left and right returns to Card index without opening a card");
    await evaluate("document.querySelector('dialog[open] input[value=guide]').click()");
    await waitFor("document.querySelector('dialog[open] kbd')");
    assert((await evaluate(tabPosition)) === initialPosition, "Guide keeps the index navigation in place");
    await key("c", "KeyC", 67);
    assert(await evaluate("!!document.querySelector('dialog[open] kbd')"), "C does not activate Close");
    await evaluate(`${recent}.click()`);
    const lastDraw = `document.querySelector('dialog[open] [aria-label="Recent draws"] button')`;
    await waitFor(lastDraw);
    assert((await evaluate(tabPosition)) === initialPosition, "Hunt log keeps the index navigation in place");
    await evaluate(`${lastDraw}.click()`);
    await waitFor("document.querySelector('dialog[open] h2')?.textContent.trim() === 'Edit card'");
    assert((await evaluate("location.hash")) === drawHash, "Inspecting the recent draw in the card index preserves the draw");
    await key("b", "KeyB", 66);
    await waitFor(`document.activeElement === ${lastDraw}`);
    await key("Enter");
    await waitFor(`document.activeElement === ${back}`);
    await key("Escape");
    await waitFor("!document.querySelector('dialog[open]')");
    await settle("dialog:has(.events)");

    await openMenu();
    await activateMenuButton("Tracks of Death settings");
    await waitFor(menuButton("Export tracker sheets"));
    assert((await evaluate("location.hash")) === drawHash, "Opening the tracker controls preserves the draw");
    await activate("Back to menu");

    await activate("Close menu");
    await waitFor(`!${drawer}.open`);
    const drawUrl = await evaluate<string>("location.href");
    await evaluate(`new Promise((resolve, reject) => {
      const request = indexedDB.open("guidepost");
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction("entries", "readwrite");
        tx.oncomplete = () => { db.close(); resolve(true); };
        tx.onabort = () => reject(tx.error);
        const ownerId = "guest";
        for (const [contentId, editionId] of [
          ["expansion-lonely-tree", "1-6"], ["expansion-gamblers-chest", "box"], ["pillar-fade", "box"],
          ["doll", "first-run"], ["before-the-wall", "box"], ["devil-satan", "box"]
        ]) {
          tx.objectStore("entries").put({ id: JSON.stringify([ownerId, contentId, editionId]), ownerId, contentId, editionId, state: {owned: true} });
        }
      };
    })`);
    await send("Page.navigate", { url: "about:blank" });
    await waitFor("location.href === 'about:blank'");
    await send("Page.navigate", { url: drawUrl });
    await activate("Face-down card. Flip card");
    await waitFor(`${cardLabel} && ${deckLabel}`);
    assert((await evaluate("location.hash")) === drawHash, "Reload preserves the drawn event link");
    assert((await evaluate(cardLabel)) === drawnCard, "Reload restores the same drawn card");
    assert((await evaluate(deckLabel)) === deckCount, "Reload preserves the remaining deck count");
    await openMenu();
    await activateMenuButton("Tracks of Death settings");
    await waitFor(`${markOwned} && !${markOwned}.disabled`);
    await evaluate(`${objectOfDesire}.click()`);
    await activateMenuButton("Mark owned items");
    for (const item of ["expansion-lonely-tree", "object-of-desire", "arc", "scout", "fade", "baby-and-the-sword", "doll", "devil-satan"]) {
      assert(await evaluate(`${drawer}.querySelector('input[id$="-${item}"]').checked`), `Collection selects ${item}`);
    }
    assert(await evaluate(`!${drawer}.querySelector('input[id$="-wall"]').checked`), "The Wall requires both products");
    assert(await evaluate(`${flowerKnight}.checked && !${pack(2)}.checked`), "Manual selections and pack choices are preserved");

    await activateMenuButton("Reset decks");
    const confirmReset = `[...document.querySelectorAll('dialog[open] .controls button')].find(button => button.textContent.trim() === 'Reset decks')`;
    await waitFor(confirmReset);
    await evaluate(`${confirmReset}.click()`);
    const pathDeck = "document.querySelector('button.deck[data-track=path]:enabled')";
    await waitFor(`location.hash === '' && ${pathDeck}`);
    await reload();
    await waitFor(`${pathDeck}`);
    assert(await evaluate("!document.querySelector('.deck .discarded')"), "Reset clears discards across reload");
    // A reload can restore the menu's persisted history entry.
    if (!(await evaluate(`${drawer}.open`))) await openMenu();
    await activateMenuButton("Tracks of Death settings");
    await waitFor(`${pack(1)} && !${pack(1)}.disabled`);
    assert(
      await evaluate(`${pack(1)}.checked && ${pack(4)}.checked && ${objectOfDesire}.checked`),
      "Reset preserves the applied pack and promo settings",
    );
    await activate("Back to menu");
    await activate("Close menu");
    await waitFor(`!${drawer}.open`);
    await evaluate(`${pathDeck}.click()`);
    const undo = `document.querySelector('button[aria-label="Undo"]')`;
    await waitFor(`document.querySelector('[data-tracks-primary]:enabled') && ${undo}`);
    assert(await evaluate(`${undo}.disabled`), "Reset clears undo history across reload");
  },
);
