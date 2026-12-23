import { runBrowser } from "./support/harness.mts";

await runBrowser(
  { name: "tracks", diagnostics: "JSON.stringify({url:location.href,text:document.body.innerText})" },
  async ({ base, send, evaluate, waitFor, activate, activateMenuButton, menuButton, assert, key, settle }) => {
    const drawer = "document.querySelector('dialog[data-swipe-ignore]')";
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
    await activate("Tracks of Death settings");
    await waitFor(`${pack(4)} && !${pack(4)}.matches(':disabled')`);
    assert(await evaluate("location.hash === '#/99'"), "The Tracks gear leaves Standard Hunt open");
    assert(
      await evaluate(`!${pack(1)}.checked && !${pack(1)}.matches(':disabled') && !${pack(4)}.checked`),
      "Pack 1 and Pack 4 default off",
    );

    await choose(1);
    assert(await evaluate(`${pack(1)}.checked`), "Pack 1 can be checked");
    const flowerKnight = `${drawer}.querySelector('input[id$="-expansion-flower-knight"]')`;
    assert(await evaluate(`!${flowerKnight}.closest("details").open`), "Expansions start collapsed");
    await evaluate(`${flowerKnight}.closest("details").querySelector("summary").click()`);
    assert(await evaluate(`${flowerKnight}.closest("details").open`), "Expansions can be opened");
    await evaluate(`${flowerKnight}.click()`);
    await choose(2);
    assert(await evaluate(`${pack(2)}.checked && ${flowerKnight}.checked`), "Pack 2 uses the selected expansion");
    await choose(2);
    assert(await evaluate(`!${pack(2)}.checked && ${flowerKnight}.checked`), "Disabling Pack 2 preserves the expansion selection");
    const objectOfDesire = `${drawer}.querySelector('input[id$="-object-of-desire"]')`;
    await evaluate(`${objectOfDesire}.click()`);
    assert(await evaluate(`${objectOfDesire}.checked`), "Object of Desire can be enabled");
    assert(await evaluate(`!${drawer}.querySelector('[id$="-object-of-desire-deck"]')`), "Enabling Object of Desire keeps its deck fixed");
    const allPromos = `${drawer}.querySelector('input[aria-label="Select all: Promo/CE Events"]')`;
    const gregalope = `${drawer}.querySelector('input[id$="-gregalope"]')`;
    const promoGroup = `${gregalope}.closest("details")`;
    await waitFor(`${allPromos} && !${allPromos}.disabled`);
    await evaluate(`${allPromos}.click()`);
    await waitFor(`${promoGroup}.querySelector('summary').textContent.includes("8 selected")`);
    assert(await evaluate(`${promoGroup}.querySelectorAll("input:checked").length === 8`), "Select all includes all eight promo controls");
    await evaluate(`${allPromos}.click()`);
    await waitFor(`${promoGroup}.querySelector('summary').textContent.includes("0 selected")`);
    await evaluate(`${gregalope}.click()`);
    await waitFor(`${allPromos}.indeterminate && ${gregalope}.checked`);
    await choose(4);
    await activateMenuButton("Apply");
    await waitFor(`${drawer}.innerText.includes('Deck settings saved.')`);
    await activate("Back to menu");
    await activate("Close menu");
    await waitFor(`!${drawer}.open`);

    await openMenu();
    await activateMenuButton("Tracks of Death");
    await waitFor(`!${drawer}.open && location.hash === '#/tracks'`);
    await send("Page.navigate", { url: "about:blank" });
    await waitFor("location.href === 'about:blank'");
    await send("Page.navigate", { url: new URL("/kdm/hunt/#/tracks", base).href });
    await waitFor("location.hash === '#/tracks' && document.querySelector('button.deck:not(:disabled)')");

    await openMenu();
    await activate("Hunt event settings");
    const artwork = `${drawer}.querySelector('select[id$="-option"]')`;
    await waitFor(artwork);
    assert(
      await evaluate(`${drawer}.querySelector('input[id$="-gregalope-ce"]').checked`),
      "Standard Hunt shares the Gregalope selection after reload",
    );
    await evaluate(`(() => {
      const select = ${artwork};
      select.value = 'fen';
      select.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
    assert(await evaluate("location.hash === '#/tracks'"), "Changing Standard artwork from Tracks preserves the Tracks hash");
    await activate("Back to menu");
    await activate("Close menu");
    await waitFor(`!${drawer}.open`);

    await openMenu();
    await activate("Tracks of Death settings");
    await waitFor(`${pack(4)}?.checked`);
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
    await waitFor("location.hash.startsWith('#/tracks/') && location.hash !== '#/tracks/draw'");
    const drawHash = await evaluate<string>("location.hash");
    const cardLabel = "document.querySelector('.drawn button.card.front-facing')?.getAttribute('aria-label')";
    const deckLabel = `document.querySelector('button[aria-label^="Select deck, The Beaten Path,"]')?.getAttribute('aria-label')`;
    await waitFor(`${cardLabel} && ${deckLabel}`);
    const drawnCard = await evaluate<string>(cardLabel);
    const deckCount = await evaluate<string>(deckLabel);
    await key("/", "Slash", 191);
    const recent = "document.querySelector('dialog[open] input[value=recent]')";
    await waitFor(recent);
    await settle("dialog[open]");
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
      "Dragging previews Recent without selecting it",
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
    assert((await evaluate(tabPosition)) === initialPosition, "Swiping left and right returns to Cards without opening a card");
    await evaluate("document.querySelector('dialog[open] input[value=guide]').click()");
    await waitFor("document.querySelector('dialog[open] kbd')");
    assert((await evaluate(tabPosition)) === initialPosition, "Guide keeps the index navigation in place");
    await evaluate(`${recent}.click()`);
    const lastDraw = `document.querySelector('dialog[open] [aria-label="Recent draws"] button')`;
    await waitFor(lastDraw);
    assert((await evaluate(tabPosition)) === initialPosition, "Recent keeps the index navigation in place");
    await evaluate(`${lastDraw}.click()`);
    await waitFor("document.querySelector('dialog[open] h2')?.textContent.trim() === 'Edit card'");
    assert((await evaluate("location.hash")) === drawHash, "Inspecting the recent draw in the card index preserves the draw");
    await key("Escape");
    await waitFor("!document.querySelector('dialog[open]')");
    await settle("dialog:has(.events)");

    await openMenu();
    await activate("Tracks of Death settings");
    await waitFor(menuButton("Export tracker sheets"));
    assert((await evaluate("location.hash")) === drawHash, "Opening the tracker controls preserves the draw");
    await activate("Back to menu");

    await activateMenuButton("Hunt Events");
    await waitFor(`!${drawer}.open && !location.hash.startsWith('#/tracks') && document.querySelector('button.selection')`);
    assert(
      await evaluate("document.querySelector('button.random')?.textContent.includes('Random')"),
      "Standard Hunt returns with its dice and Random button",
    );

    await openMenu();
    await activateMenuButton("Tracks of Death");
    await waitFor(`!${drawer}.open && location.hash.startsWith('#/tracks')`);
    assert((await evaluate("location.hash")) === drawHash, "Switching back restores the drawn event link");
    await waitFor(cardLabel);
    assert((await evaluate(cardLabel)) === drawnCard, "Switching back restores the same drawn card");
    assert((await evaluate(deckLabel)) === deckCount, "Switching modes preserves the remaining deck count");
  },
);
