import type { Save } from "../../src/lib/kdm/tracks/decks.ts";
import { runBrowser } from "./support/harness.mts";

await runBrowser(
  { name: "tracks-reader", diagnostics: "JSON.stringify({url:location.href,text:document.body.innerText})" },
  async ({ base, send, reload, evaluate, waitFor, activate, assert, key, viewport, settle, saveScreenshot }) => {
    const path = "document.querySelector('button.deck[data-track=path]')";
    const draw = "document.querySelector('[data-tracks-primary]')";
    const trigger = "document.querySelector('button.selection')";
    const trail = "document.querySelector('button.deck[data-track=trail]')";
    const card = "document.querySelector('.stage button.card:enabled')";
    const count = `${trigger}.querySelector('.count').textContent`;
    await viewport(375, 740, true);
    await send("Page.navigate", { url: new URL("/kdm/tracks/", base).href });
    await waitFor(`${path} && !${path}.disabled`);
    const countAboveTitle = `${path}.querySelector('.remaining').getBoundingClientRect().bottom < ${path}.querySelector('strong').getBoundingClientRect().top`;
    assert(await evaluate(countAboveTitle), "Narrow decks keep the count above the title");
    assert(await evaluate("!document.querySelector('.deck .discarded')"), "Fresh decks omit the discard count");
    await saveScreenshot("settlement.png");
    const center = await evaluate<{ x: number; y: number }>(`(() => {
      const {x, y, width, height} = ${path}.getBoundingClientRect();
      return {x: x + width / 2, y: y + height / 2};
    })()`);
    const moving = `${path}.getAnimations({subtree:true}).some(animation => animation.effect.getTiming().iterations === Infinity)`;
    const ripple = `${path}.querySelector('.ripple')`;
    await send("Input.dispatchMouseEvent", { type: "mousePressed", ...center, button: "left", clickCount: 1 });
    await waitFor(`${ripple}?.getAnimations().some(animation => animation.playState === 'running') && !${moving}`);
    await waitFor(moving, 2000);
    assert(await evaluate(`${ripple}?.classList.contains('complete')`), "The hold ripple fills the deck as shuffling starts");
    await send("Input.dispatchMouseEvent", { type: "mouseReleased", ...center, button: "left", clickCount: 1 });
    await waitFor(`!${moving} && !${ripple}`);
    assert(await evaluate(`!!${path}`), "Holding the mouse button shuffles without opening the deck");
    await send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [center] });
    await waitFor(moving);
    await send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await waitFor(`!${moving}`);
    assert(await evaluate(`!!${path}`), "A long press shuffles without opening the deck");
    await send("Input.dispatchMouseEvent", { type: "mousePressed", ...center, button: "left", clickCount: 1 });
    const dragged = { ...center, x: center.x + 60 };
    await send("Input.dispatchMouseEvent", { type: "mouseMoved", ...dragged, buttons: 1 });
    await settle("button.deck[data-track=path]");
    const pull = await evaluate<number>(`parseFloat(getComputedStyle(${path}).translate)`);
    assert(pull > 0 && pull < dragged.x - center.x, "The deck follows a straight drag a short distance");
    assert(await evaluate(`!${moving}`), "A straight drag does not shuffle");
    await send("Input.dispatchMouseEvent", { type: "mouseReleased", ...dragged, button: "left", clickCount: 1 });
    await settle("button.deck[data-track=path]");
    assert(
      await evaluate(`Math.abs(${path}.getBoundingClientRect().x + ${path}.offsetWidth / 2 - ${center.x}) < 1`),
      "The deck returns after a drag",
    );
    await send("Input.dispatchMouseEvent", { type: "mousePressed", ...center, button: "left", clickCount: 1 });
    await send("Input.dispatchMouseEvent", { type: "mouseMoved", ...dragged, buttons: 1 });
    await send("Input.dispatchMouseEvent", { type: "mouseMoved", ...center, buttons: 1 });
    await send("Input.dispatchMouseEvent", { type: "mouseMoved", ...dragged, buttons: 1 });
    await waitFor(moving);
    const readSave = () =>
      evaluate<Save>(`new Promise(resolve => {
      const open = indexedDB.open("guidepost");
      open.onsuccess = () => {
        const read = open.result.transaction("huntDecks").objectStore("huntDecks").get("settlement-v2");
        read.onsuccess = () => {
          resolve(read.result);
          open.result.close();
        };
      };
    })`);
    const { current, undo } = await readSave();
    const previous = undo.at(-1)!.piles;
    assert(
      undo.length === 3 &&
        previous.path?.some((id, i) => id !== current.piles.path[i]) &&
        previous.trail === undefined &&
        previous.unknown === undefined,
      "Each gesture saves one shuffle of only the shaken deck",
    );
    await send("Input.dispatchMouseEvent", { type: "mouseReleased", ...dragged, button: "left", clickCount: 1 });
    await waitFor(`!${moving}`);
    assert(await evaluate(`!!${path}`), "Shaking leaves the deck closed on release");
    const digit = { key: "1", code: "Digit1", windowsVirtualKeyCode: 49 };
    await send("Input.dispatchKeyEvent", { type: "keyDown", ...digit });
    await waitFor(moving);
    await send("Input.dispatchKeyEvent", { type: "keyUp", ...digit });
    await waitFor(`!${moving}`);
    assert(await evaluate(`!!${path}`), "Holding a number shuffles without selecting the deck");
    const point = (await evaluate(
      "(() => { const {x,y,width,height} = document.querySelector('button.settings').getBoundingClientRect(); return {x:x+width/2,y:y+height/2}; })()",
    )) as { x: number; y: number };
    await send("Input.dispatchMouseEvent", { type: "mousePressed", ...point, button: "left", clickCount: 1 });
    await send("Input.dispatchMouseEvent", { type: "mouseReleased", ...point, button: "left", clickCount: 1 });
    await waitFor("document.querySelector('dialog[open]')?.innerText.includes('Event packs')");
    await settle("dialog[open]");
    await evaluate("document.querySelector('dialog[open] summary').scrollIntoView({block:'center',behavior:'instant'})");
    await saveScreenshot("optional-events.png");
    await key("Escape", "Escape", 27);
    await waitFor("!document.querySelector('dialog[open]')");
    await activate("Edit settlement name, Unnamed Settlement 1");
    await waitFor("document.activeElement.matches('.settlement-form input')");
    await send("Input.insertText", { text: "Temporary" });
    await key("Escape", "Escape", 27);
    await waitFor("document.activeElement.getAttribute('aria-label') === 'Edit settlement name, Unnamed Settlement 1'");
    await activate("Edit settlement name, Unnamed Settlement 1");
    await send("Input.insertText", { text: "Lantern" });
    await evaluate("document.activeElement.blur()");
    await waitFor("document.querySelector('h1')?.textContent.includes('Lantern') && !document.querySelector('button.deck').disabled");
    await activate("Edit settlement name, Lantern");
    await send("Input.insertText", { text: "Ashfall" });
    await evaluate("document.querySelector('.settlement-form').requestSubmit()");
    await waitFor("document.querySelector('h1')?.textContent.includes('Ashfall') && !document.querySelector('button.deck').disabled");
    const renamed = await readSave();
    await activate("Edit settlement name, Ashfall");
    await send("Input.insertText", { text: " Ashfall " });
    await evaluate("document.querySelector('.settlement-form').requestSubmit()");
    await waitFor("!document.querySelector('.settlement-form')");
    assert((await readSave()).revision === renamed.revision, "Submitting the same trimmed name leaves the saved revision unchanged");
    await send("Input.dispatchKeyEvent", { type: "keyDown", ...digit });
    await send("Input.dispatchKeyEvent", { type: "keyUp", ...digit, key: "!", modifiers: 8 });
    await waitFor(`${draw} && !${draw}.disabled && document.activeElement === ${draw}`);
    assert(await evaluate(`!!${draw}`), "Releasing the same physical key with Shift selects the deck without a hold");
    const before = Number(await evaluate(count));
    const summary = "document.querySelector('.deck-summary')";
    assert(
      await evaluate(`${summary}?.innerText.includes('The Beaten Path') && !document.querySelector('.stage button') && !${card}`),
      "An undrawn deck shows its name and leaves Draw in the footer",
    );
    await settle(".stage");
    const glow = "getComputedStyle(document.querySelector('main.tracks'), '::before')";
    await waitFor(`${glow}.opacity === '1'`);
    const background = await evaluate(`${glow}.backgroundImage`);
    await saveScreenshot("ready.png");
    await evaluate(`const stage = document.querySelector('.stage');
      function observeDeal() {
        const moving = stage.querySelector('.presentation');
        const back = moving?.querySelector('.card:not(.front-facing) img');
        if (back?.checkVisibility() && moving.getAnimations().length) window.dealtBack = true;
        if (!window.firstReveal && !window.dealtBack && !matchMedia("(prefers-reduced-motion: reduce)").matches) requestAnimationFrame(observeDeal);
      }
      observeDeal();
      document.querySelector('.stage').addEventListener('transitionrun', event => {
      if (event.target.matches('button.card') && event.propertyName === 'transform') window.firstReveal = true;
    }); ${draw}.click()`);
    const faceDown = ".stage button[aria-label='Face-down card. Flip card']";
    const hiddenCard = `document.querySelector(${JSON.stringify(faceDown + ":enabled")})`;
    await waitFor(`location.hash.startsWith('#/') && ${hiddenCard}`);
    assert(await evaluate(`Number(${count}) === ${before - 1}`), "Drawing removes the face-down card from the deck immediately");
    const hash = await evaluate("location.hash");
    await settle(".stage");
    assert(await evaluate("window.dealtBack || matchMedia('(prefers-reduced-motion: reduce)').matches"), "The card slides in face down");
    assert(await evaluate("!window.firstReveal"), "Drawing leaves the card face down");
    const { revision } = await readSave();
    await evaluate(`
      ${draw}.focus();
      window.footerChanges = new MutationObserver(() => window.footerFlashed = true);
      window.footerChanges.observe(document.querySelector('footer'), { subtree: true, attributes: true, attributeFilter: ['disabled'] });
      ${hiddenCard}.click();
    `);
    await waitFor(`${card}?.classList.contains('front-facing')`);
    assert(await evaluate(`Number(${count}) === ${before - 1}`), "Revealing the card leaves the deck count unchanged");
    await evaluate("window.footerChanges.disconnect()");
    assert(
      await evaluate(`!window.footerFlashed && document.activeElement === ${draw}`),
      "Revealing a card keeps footer controls steady and focused",
    );
    assert((await evaluate("location.hash")) === hash, "Flipping preserves the card URL");
    await settle(".stage");
    assert(await evaluate("window.firstReveal || matchMedia('(prefers-reduced-motion: reduce)').matches"), "The flip reveals the front");
    assert(
      await evaluate(`${glow}.opacity === '1' && ${glow}.backgroundImage === ${JSON.stringify(background)}`),
      "The reader keeps the selected deck gradient",
    );
    await saveScreenshot("reader.png");
    await key("ArrowLeft");
    await waitFor(`${card} && !${card}.classList.contains('front-facing')`);
    await key("ArrowRight");
    await waitFor(`${card}?.classList.contains('front-facing')`);
    assert((await readSave()).revision === revision, "The first reveal and subsequent flips leave the saved revision unchanged");
    await activate("Open menu");
    await waitFor("document.querySelector('dialog[open]')?.innerText.includes('Tracks of Death')");
    await settle("dialog[open]");
    await saveScreenshot("drawer.png");
    await key("2", "Digit2", 50);
    assert(await evaluate(`!!${card} && !!document.querySelector('dialog[open]')`), "The menu blocks deck shortcuts");
    await key("Escape", "Escape", 27);
    await waitFor("!document.querySelector('dialog[open]')");

    await evaluate(`${trigger}.focus();${trigger}.click()`);
    await waitFor(`location.hash === '' && ${path} && document.activeElement === ${path}`);
    assert(await evaluate("!document.querySelector('.reader:not([inert])')"), "The departing reader cannot take focus");
    await waitFor(`${glow}.opacity === '0'`);
    assert(await evaluate("!document.querySelector('.reader, dialog[open]')"), "Select deck returns directly to the Tracks page");
    await evaluate(`${path}.click()`);
    await waitFor(`${card} && !${draw}.disabled`);
    assert((await readSave()).revision === revision, "Reopening the selected deck leaves the saved revision unchanged");
    await evaluate(`${trigger}.focus();${trigger}.click()`);
    await waitFor(`location.hash === '' && ${path} && document.activeElement === ${path}`);
    await waitFor("!document.querySelector('.reader, dialog[open]')");
    await key("r", "KeyR", 82);
    assert(
      await evaluate(`${path}.querySelector('.remaining').innerText.trim() === '${before - 1} left'`),
      "Draw shortcut is inactive on the Tracks page",
    );
    assert(
      await evaluate(
        `${path}.querySelector('.discarded')?.innerText === '1 discarded' && document.querySelectorAll('.deck .discarded').length === 1`,
      ),
      "Only the deck that supplied the card shows a discard",
    );
    assert(
      await evaluate(
        `${path}.querySelector('.remaining').getBoundingClientRect().right < ${path}.querySelector('.discarded').getBoundingClientRect().left`,
      ),
      "Narrow decks show the remaining count to the left of the discard count",
    );
    await send("Input.dispatchMouseEvent", { type: "mousePressed", ...center, button: "left", clickCount: 1 });
    await waitFor(moving);
    assert(
      await evaluate(`Number(${path}.querySelector('.remaining b').textContent) === ${before}`),
      "Shuffling returns the drawn card before the animation",
    );
    assert(await evaluate("!document.querySelector('.deck .discarded')"), "Shuffling the last discard back hides the count");
    await send("Input.dispatchMouseEvent", { type: "mouseReleased", ...center, button: "left", clickCount: 1 });
    await waitFor(`!${moving}`);
    await evaluate(`${trail}.click()`);
    await waitFor(`${trigger}?.getAttribute('aria-label').includes('Monster') && !${draw}.disabled`);
    assert(await evaluate(`location.hash === '' && ${summary} && !${card}`), "Switching decks hides the previous event");
    const undoButton = `document.querySelector('button[aria-label="Undo"]')`;
    assert(await evaluate(`${undoButton}.disabled`), "Path shuffles and draws do not enable Undo on a fresh Trail");
    await evaluate(`${draw}.click()`);
    await waitFor(`${hiddenCard} && !${undoButton}.disabled`);
    const trailHash = await evaluate("location.hash");

    await key("ArrowUp", "ArrowUp", 38);
    await waitFor(`${trail} && document.activeElement === ${trail} && !document.querySelector('.reader')`);
    await evaluate(`${path}.click()`);
    await waitFor(`document.activeElement === ${draw} && !${draw}.disabled && ${summary}`);
    assert(await evaluate(`location.hash === '' && !${card}`), "The shuffled deck opens ready to draw without its previous event");
    await activate("Undo");
    await waitFor(`Number(${count}) === ${before - 1} && !${draw}.disabled`);
    assert((await evaluate("location.hash")) === hash, "Undoing the shuffle restores the discard and keeps the drawn event");
    const checkUndoSlide = async (phase: "enter" | "exit") => {
      if (await evaluate("matchMedia('(prefers-reduced-motion: reduce)').matches")) return;
      const entering = phase === "enter";
      const selector = entering ? ".drawn:not([inert]) .presentation" : ".drawn[inert]";
      const frames = `document.querySelector('${selector}')?.getAnimations()
        .map(animation => animation.effect.getKeyframes()).find(keys => keys.some(key => key.translate))`;
      await waitFor(frames);
      const offset = await evaluate<number>(`parseFloat(${frames}.at(${entering ? 0 : -1}).translate)`);
      if (entering) assert(offset > 0, "Undo brings the previous card in from the right");
      else assert(offset < 0, "Undo sends the current card out to the left");
    };
    await waitFor(card);
    await activate("Undo");
    await waitFor(`${summary} && !${draw}.disabled`);
    await checkUndoSlide("exit");
    await settle(".stage");
    assert(await evaluate(`location.hash === '' && Number(${count}) === ${before}`), "Undo reverses the draw and reveal together");
    await evaluate(`${draw}.click()`);
    await waitFor(`location.hash === ${JSON.stringify(hash)} && ${hiddenCard}`);
    await waitFor(`${trigger} && ${trigger}.getAttribute('aria-label').includes('Beaten') && Number(${count}) === ${before - 1}`);
    await evaluate(`${draw}.click()`);
    await waitFor(`Number(${count}) === ${before - 2} && document.querySelector('.drawn:not([inert]) button.card:enabled')`);
    await settle(".stage");
    await activate("Undo");
    await checkUndoSlide("exit");
    await checkUndoSlide("enter");
    await waitFor(`location.hash === ${JSON.stringify(hash)} && Number(${count}) === ${before - 1}`);
    await reload();
    await waitFor(`location.hash === ${JSON.stringify(hash)} && ${hiddenCard} && !${trigger}.disabled`);
    await key("/", "Slash", 191);
    const logTab = "document.querySelector('dialog[open] input[value=recent]')";
    await waitFor(logTab);
    await evaluate(`${logTab}.click()`);
    const log = `document.querySelector('dialog[open] [aria-label="Recent draws"]')`;
    await waitFor(log);
    assert(
      await evaluate(`(() => {
        const rows = [...${log}.querySelectorAll('li')];
        const times = rows.map(row => Date.parse(row.querySelector('time')?.dateTime));
        return rows.length === 2 && rows[0].querySelector('[data-track=path]') &&
          rows[1].querySelector('[data-track=trail]') && times[0] >= times[1];
      })()`),
      "The Hunt log restores both face-down draws newest first with their draw times",
    );
    await key("Escape");
    await waitFor("!document.querySelector('dialog[open]')");
    await evaluate(`${trigger}.click()`);
    await waitFor(`${path} && !${path}.disabled && !document.querySelector('.reader')`);
    await evaluate(`${trail}.click()`);
    await waitFor(`${hiddenCard} && !${undoButton}.disabled`);
    assert((await evaluate("location.hash")) === trailHash, "Path undos preserve the Trail draw and its history across reload");
    await activate("Undo");
    await waitFor(`${summary} && ${undoButton}.disabled && !${draw}.disabled`);
    assert(await evaluate(`${trigger}.getAttribute('aria-label').includes('Monster')`), "Undo stays on the selected Trail");
    await settle(".stage");
    await evaluate(`${trigger}.click()`);
    await waitFor(`${path} && !${path}.disabled && !document.querySelector('.reader')`);
    assert(
      await evaluate("[...document.querySelectorAll('h1')].some(heading => heading.textContent.includes('Ashfall'))"),
      "Reload restores the settlement name",
    );
    await viewport(1280, 900, false);
    assert(
      await evaluate(`(() => {
        const deck = ${path};
        const remaining = deck.querySelector('.remaining');
        return remaining.innerText.trim() === '${before - 1} cards left' &&
          deck.querySelector('.discarded')?.innerText === '1 discarded' &&
          remaining.getBoundingClientRect().top > deck.querySelector('.description').getBoundingClientRect().bottom;
      })()`),
      "The wide settlement restores the face-down discard and shows the remaining count below the deck description",
    );
    await saveScreenshot("settlement-wide.png");

    const hoverDeck = async (deck: string) => {
      const { x, y } = await evaluate<{ x: number; y: number }>(`(() => {
        const bounds = ${deck}.getBoundingClientRect();
        return { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
      })()`);
      await send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
      await settle("main.tracks");
      await waitFor(`${deck}.matches(':hover') && ${glow}.opacity === '1'`);
      return evaluate<{ background: string; duration: number; peak: number }>(`(() => {
        const main = document.querySelector('main.tracks');
        const pulse = main.getAnimations({ subtree: true }).find(animation =>
          animation.effect.target === main && animation.effect.getTiming().iterations === Infinity);
        const duration = pulse?.effect.getTiming().duration ?? 0;
        if (pulse) {
          pulse.pause();
          pulse.currentTime = duration / 2;
        }
        return { background: ${glow}.backgroundImage, duration, peak: Number(${glow}.scale) };
      })()`);
    };
    const unknown = "document.querySelector('button.deck[data-track=unknown]')";
    await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }] });
    const pathGlow = await hoverDeck(path);
    const trailGlow = await hoverDeck(trail);
    const unknownGlow = await hoverDeck(unknown);
    assert(new Set([pathGlow.background, trailGlow.background, unknownGlow.background]).size === 3, "Each deck has its own glow color");
    assert(
      pathGlow.duration > trailGlow.duration && trailGlow.duration > unknownGlow.duration && unknownGlow.duration > 0,
      "The page glow pulses faster on each successive deck",
    );
    assert(
      1 < pathGlow.peak && pathGlow.peak < trailGlow.peak && trailGlow.peak < unknownGlow.peak,
      "The page glow expands further on each successive deck",
    );
    await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
    const still = await hoverDeck(unknown);
    assert(still.duration === 0 && still.background === unknownGlow.background, "Reduced motion keeps the hover color without pulsing");
    await send("Emulation.setEmulatedMedia", { features: [] });
    await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 1, y: 1 });
    await waitFor(`${glow}.opacity === '0'`);
  },
);
