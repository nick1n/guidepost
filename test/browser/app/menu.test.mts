import { runBrowser } from "../support/harness.mts";

await runBrowser(
  {
    name: "menu",
    diagnostics:
      "JSON.stringify({text:document.body.innerText.slice(0,4000),state:history.state,dialog:document.querySelector('dialog[data-swipe-ignore]')?.outerHTML.slice(0,700),active:document.activeElement?.outerHTML.slice(0,400)})",
  },
  async ({ base, send, reload, evaluate, waitFor, activate, assert, saveScreenshot, viewport, key, activateMenuButton, settle }) => {
    const settings = async () => {
      await activateMenuButton("Site settings");
      await waitFor("document.querySelector('dialog[data-swipe-ignore] select') !== null");
    };
    const open = async () => {
      await evaluate("document.querySelector('[data-menu-trigger]').focus()");
      await activate("Open menu");
      await waitFor("document.querySelector('dialog[data-swipe-ignore]')?.open && document.activeElement?.matches('[data-menu-trigger]')");
      await settle("dialog[data-swipe-ignore] .sheet", false);
    };
    const closed = async () => {
      await waitFor(
        "!document.querySelector('dialog[data-swipe-ignore]')?.open && getComputedStyle(document.documentElement).overflow !== 'hidden'",
      );
    };
    const escape = async () => {
      await key("Escape");
      await closed();
    };
    const screenshot = async (name: string) => {
      await saveScreenshot(`menu-${name}.png`);
    };
    const gesture = async (selector: string, offsets: number | number[], input: "mouse" | "touch" = "mouse") => {
      const point = await evaluate<{ x: number; y: number }>(
        `(()=>{const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+Math.min(r.height/2,20)}})()`,
      );
      if (input === "touch") await send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ ...point, id: 1 }] });
      else await send("Input.dispatchMouseEvent", { type: "mousePressed", ...point, button: "left", clickCount: 1 });
      const samples: number[] = [];
      const moves = typeof offsets === "number" ? [0.05, 0.1, 0.25, 0.5, 0.75, 1].map((fraction) => offsets * fraction) : offsets;
      for (const offset of moves) {
        const position = { x: point.x, y: point.y + offset };
        if (input === "touch") await send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ ...position, id: 1 }] });
        else await send("Input.dispatchMouseEvent", { type: "mouseMoved", ...position, button: "left", buttons: 1 });
        await evaluate("new Promise(requestAnimationFrame)");
        samples.push(
          await evaluate(
            "parseFloat(getComputedStyle(document.querySelector('dialog[data-swipe-ignore] .sheet')).translate.split(' ')[1] ?? '0')",
          ),
        );
      }
      if (input === "touch") await send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      else
        await send("Input.dispatchMouseEvent", {
          type: "mouseReleased",
          x: point.x,
          y: point.y + moves.at(-1)!,
          button: "left",
          clickCount: 1,
        });
      return samples;
    };

    await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
    await viewport(1280);
    for (const path of ["/", "/kdm/hunt/"]) {
      await send("Page.navigate", { url: new URL(path, base).href });
      await waitFor("Boolean(document.querySelector('[data-menu-trigger]') && document.querySelector('dialog[data-swipe-ignore]'))");
      await waitFor("document.documentElement.hasAttribute('data-glass')");
      if (path === "/") {
        assert(
          await evaluate(`(() => {
            const dialog = document.querySelector('dialog[data-swipe-ignore]');
            dialog.querySelector("button").focus();
            return dialog.offsetHeight > 0 && !dialog.contains(document.activeElement) && !dialog.open;
          })()`),
          "The homepage drawer is measured before first use and its hidden controls cannot take focus",
        );
      }
      await evaluate("document.fonts.ready");
      await evaluate(`document.querySelector('[data-menu-trigger]').focus()`);
      await key("Escape");
      await waitFor("document.querySelector('dialog[data-swipe-ignore]').open");
      assert(
        await evaluate("document.activeElement?.matches('[data-menu-trigger][aria-label=\"Close menu\"]')"),
        `${path}: Escape focuses the close button`,
      );
      await evaluate("window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',repeat:true}))");
      assert(
        await evaluate("document.querySelector('dialog[data-swipe-ignore]').open"),
        `${path}: Escape opens the menu and ignores held-key repeats`,
      );
      await evaluate("window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}))");
      await closed();
      assert(true, `${path}: Escape closes the menu`);
      if (path === "/kdm/hunt/") {
        await evaluate("document.querySelector('.selection').click()");
        await waitFor("document.querySelector('dialog:has(.dice)').open");
        await key("Escape");
        await waitFor("!document.querySelector('dialog:has(.dice)').open");
        assert(
          await evaluate("!document.querySelector('dialog[data-swipe-ignore]').open"),
          "Escape dismisses the active picker without opening the menu",
        );
      }
    }
    await send("Page.navigate", { url: new URL("/kdm/collection/#/content?q=kingdom%20death%20monster", base).href });
    await waitFor("document.querySelector('article input[type=checkbox]:not(:disabled)') !== null");
    await evaluate(`(()=>{
      const input=document.querySelector('input[type=search]');
      input.focus();input.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
      for(const modifier of ['ctrlKey','altKey','metaKey','isComposing'])window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',[modifier]:true}));
    })()`);
    assert(
      await evaluate("!document.querySelector('dialog[data-swipe-ignore]').open"),
      "Escape in a search field and modified shortcuts leave the menu closed",
    );
    await evaluate("document.querySelector('[data-menu-trigger]').focus()");
    await evaluate("void (window.menuButtonIdentity = document.querySelector('[data-menu-trigger]'))");
    await open();
    assert(
      await evaluate(
        "document.querySelectorAll('[data-menu-trigger]').length === 1 && document.querySelector('[data-menu-trigger]') === window.menuButtonIdentity && !document.querySelector('dialog[data-swipe-ignore]').matches(':modal')",
      ),
      "One persistent menu button remains usable with a nonmodal drawer",
    );
    assert(await evaluate("getComputedStyle(document.documentElement).overflow === 'hidden'"), "Desktop menu locks background scrolling");
    assert(
      await evaluate(`["Guest", "Site settings", "Import spreadsheet", "Export spreadsheet"].every(label => {
        const row = [...document.querySelectorAll("dialog[data-swipe-ignore] .row")]
          .find(button => button.querySelector("strong")?.textContent.trim() === label);
        const icon = row?.querySelector(".icon");
        return icon?.getBoundingClientRect().width > 0 && getComputedStyle(icon).maskImage !== "none";
      })`),
      "Account, settings, and spreadsheet rows render their icons",
    );
    assert(
      await evaluate(`(() => {
        const rows = [...document.querySelectorAll('dialog[data-swipe-ignore] .content > :is(.brand, .menu-group, .navigation)')];
        const gaps = rows.slice(1).map((row, index) => row.getBoundingClientRect().top - rows[index].getBoundingClientRect().bottom);
        return rows.length === 4 && gaps[0] > 0 && gaps.every(gap => Math.abs(gap - gaps[0]) < 1);
      })()`),
      "The drawer has equal spacing between its main groups",
    );
    await screenshot("desktop-main");
    await escape();
    assert(
      await evaluate("document.querySelector('[data-menu-trigger]') === window.menuButtonIdentity"),
      "Closing retains the same menu button element",
    );
    assert(await evaluate("document.activeElement?.matches('[data-menu-trigger]')"), "Escape restores launcher focus");
    await evaluate("history.forward()");
    await waitFor("document.querySelector('dialog[data-swipe-ignore]')?.open");
    assert(true, "Forward reopens the menu history entry");
    await evaluate("history.back()");
    await closed();
    assert(true, "Back dismisses the menu and releases scrolling");
    await open();
    await reload();
    await waitFor("document.querySelector('dialog[data-swipe-ignore]')?.open");
    assert(
      !(await evaluate("document.activeElement?.matches('[data-menu-trigger]')")),
      "Reloading an open menu leaves the launcher unfocused",
    );
    await escape();
    await open();
    await gesture("dialog[data-swipe-ignore] [data-drag-handle]", 110);
    await closed();
    assert(true, "Desktop mouse drag still dismisses the menu");
    await open();
    await gesture("dialog[data-swipe-ignore] .row", 40);
    assert(
      await evaluate(
        "document.querySelector('dialog[data-swipe-ignore]').open && document.querySelector('dialog[data-swipe-ignore] h2').textContent.trim()==='Menu'",
      ),
      "Short mouse drag from a button snaps back without activating it",
    );
    await gesture("dialog[data-swipe-ignore] .row", 110);
    await closed();
    assert(true, "Desktop mouse drag from a button dismisses the menu");
    await open();
    await gesture("dialog[data-swipe-ignore] .navigation a", 40);
    assert(
      await evaluate("document.querySelector('dialog[data-swipe-ignore]').open && location.pathname.includes('collection')"),
      "Short mouse drag from a link does not navigate",
    );
    await gesture("dialog[data-swipe-ignore] .navigation a", 110);
    await closed();
    assert(await evaluate("location.pathname.includes('collection')"), "Desktop mouse drag from a link dismisses without navigating");
    await open();
    await gesture("dialog[data-swipe-ignore] .row:nth-child(2)", 0);
    await waitFor("document.querySelector('dialog[data-swipe-ignore] select') !== null");
    assert(true, "Desktop mouse click still opens Settings");
    await evaluate(
      "(()=>{const select=document.querySelector('dialog[data-swipe-ignore] select');select.value='day-first';select.dispatchEvent(new Event('change',{bubbles:true}))})()",
    );
    await evaluate("document.querySelector('.preferences input[value=auto]:checked').focus()");
    await key("ArrowLeft", "ArrowLeft", 37);
    await waitFor(`new Promise((resolve,reject)=>{
      const request=indexedDB.open('guidepost');
      request.onerror=()=>reject(request.error);
      request.onsuccess=()=>{
        const db=request.result,transaction=db.transaction('preferences'),row=transaction.objectStore('preferences').get('app');
        row.onsuccess=()=>resolve(row.result?.dateFormat==='day-first' && row.result.visualQuality==='high');
        row.onerror=()=>reject(row.error);
        transaction.oncomplete=()=>db.close();
      };
    })`);
    await screenshot("desktop-settings");
    await escape();
    assert(await evaluate("document.activeElement.matches('[data-menu-trigger]')"), "Escape closes Settings from the quality buttons");
    await reload();
    await waitFor("/\\d{2}\\/\\d{2}\\/\\d{4}/.test(document.body?.innerText ?? '')");
    await waitFor("document.querySelector('article input[type=checkbox]:not(:disabled)') !== null");
    await open();
    await settings();
    assert(
      await evaluate("document.querySelector('dialog[data-swipe-ignore] select').value === 'day-first'"),
      "Date preference survives reload",
    );
    assert(await evaluate("!!document.querySelector('.preferences input[value=high]:checked')"), "High visual quality survives reload");
    const themes = "document.querySelector('nav[aria-label=\"Showdown themes\"]')";
    assert(await evaluate(`!${themes}`), "Collection settings omit the Showdown section");
    await escape();
    await send("Page.navigate", { url: new URL("/kdm/previews/showdown4/", base).href });
    await waitFor("document.querySelector('main.showdown') && document.documentElement.hasAttribute('data-glass')");
    await open();
    await settings();
    assert(await evaluate(`!!${themes}`), "Showdown settings include the theme picker");
    await evaluate("[...document.querySelectorAll('dialog[data-swipe-ignore] a')].find(e=>e.textContent.trim()==='Obsidian').click()");
    await waitFor("location.pathname.includes('showdown1') && Boolean(document.querySelector('main.showdown'))");
    await closed();
    assert(await evaluate("document.querySelectorAll('[data-menu-trigger]').length === 1"), "Theme navigation keeps a single menu button");
    await open();
    await settings();
    assert(await evaluate(`!!${themes}`), "The incoming Showdown page supplies its own theme picker");
    await evaluate("document.querySelector('dialog[data-swipe-ignore] input[type=radio][value=default]').focus()");
    await key("ArrowLeft", "ArrowLeft", 37);
    await waitFor("document.querySelector('main.showdown').dataset.density === 'compact'");
    assert(
      await evaluate("document.activeElement.matches('input[type=radio][value=compact]:checked')"),
      "Arrow keys select and focus the adjacent density option",
    );
    await evaluate("document.querySelector('dialog[data-swipe-ignore] input[type=radio][value=comfortable]').labels[0].click()");
    await waitFor("document.querySelector('main.showdown').dataset.density === 'comfortable'");
    assert(
      await evaluate(`(() => {
        const sheet = document.querySelector('dialog[data-swipe-ignore] .sheet');
        return sheet.scrollTop === 0 && Math.abs(
          sheet.querySelector('footer').getBoundingClientRect().bottom - sheet.getBoundingClientRect().bottom
        ) < 1;
      })()`),
      "Changing density keeps the footer at the bottom of the open drawer",
    );
    await evaluate("[...document.querySelectorAll('dialog[data-swipe-ignore] a')].find(e=>e.textContent.trim()==='Folio').click()");
    await waitFor("location.pathname.includes('showdown2') && document.querySelector('main.showdown')?.dataset.density === 'comfortable'");
    await closed();
    assert(true, "Showdown density survives theme link navigation");
    await viewport(390, 844);
    await send("Emulation.setTouchEmulationEnabled", { enabled: true });
    await send("Emulation.setEmulatedMedia", {
      features: [
        { name: "prefers-reduced-motion", value: "no-preference" },
        { name: "prefers-reduced-transparency", value: "no-preference" },
      ],
    });
    await open();
    await screenshot("mobile-main");
    await gesture("dialog[data-swipe-ignore] .row", 40, "touch");
    assert(
      await evaluate(
        "document.querySelector('dialog[data-swipe-ignore]').open && document.querySelector('dialog[data-swipe-ignore] h2').textContent.trim()==='Menu'",
      ),
      "Short row drag snaps back without activating the row",
    );
    await settle("dialog[data-swipe-ignore] .sheet", false);
    const rowDrag = await gesture("dialog[data-swipe-ignore] .row", 110, "touch");
    await closed();
    assert(
      rowDrag.slice(-3).every((value, index) => Math.abs(value - 110 * [0.5, 0.75, 1][index]) < 1),
      "Touch row drag follows the finger each frame and dismisses",
    );
    await open();
    await gesture("dialog[data-swipe-ignore] .row:nth-child(2)", 0, "touch");
    await waitFor("document.querySelector('dialog[data-swipe-ignore] select') !== null");
    assert(true, "Touch tap still opens Settings");
    await screenshot("mobile-settings");
    await evaluate(
      "document.querySelector('dialog[data-swipe-ignore] input[type=range]').scrollIntoView({block:'center',behavior:'instant'})",
    );
    await gesture("dialog[data-swipe-ignore] input[type=range]", 90, "touch");
    assert(
      await evaluate("document.querySelector('dialog[data-swipe-ignore]').open"),
      "Dragging a range control does not dismiss the menu",
    );
    await evaluate("document.querySelector('dialog[data-swipe-ignore] .body').scrollTop=200");
    await waitFor("document.querySelector('dialog[data-swipe-ignore] .body').scrollTop > 0");
    await gesture("dialog[data-swipe-ignore] .body", 90, "touch");
    assert(
      await evaluate("document.querySelector('dialog[data-swipe-ignore]').open"),
      "Dragging scrolled settings content does not dismiss the menu",
    );
    const handleDrag = await gesture("dialog[data-swipe-ignore] [data-drag-handle]", 240, "touch");
    await closed();
    assert(Math.abs(handleDrag.at(-1)! - 240) < 1, "Touch handle swipe stays with the finger beyond 180px and dismisses");
    assert(
      await evaluate("document.querySelector('dialog[data-swipe-ignore] .body').scrollTop > 0"),
      "The closing drawer keeps the settings scroll position",
    );
    await open();
    assert(
      await evaluate("document.querySelector('dialog[data-swipe-ignore] .body').scrollTop === 0"),
      "Reopening after scrolled settings starts at the top",
    );
    await gesture("dialog[data-swipe-ignore] header", 110, "touch");
    await closed();
    assert(true, "Touch header swipe dismisses the menu");
    await send("Page.navigate", { url: base.href });
    await waitFor("document.querySelector('.glow .reveal') && document.documentElement.hasAttribute('data-glass')");
    const panelAlpha = () =>
      evaluate<number>(`(() => {
        const pixel = new OffscreenCanvas(1, 1).getContext("2d");
        pixel.fillStyle = getComputedStyle(document.querySelector(".landing nav")).backgroundColor;
        pixel.fillRect(0, 0, 1, 1);
        return pixel.getImageData(0, 0, 1, 1).data[3];
      })()`);
    const alpha = await panelAlpha();
    assert(alpha > 0 && alpha < 255, "Glass effects keep the homepage tools panel translucent");
    await open();
    await settings();
    await activateMenuButton("Glass effects");
    assert((await panelAlpha()) === 255, "Turning off Glass effects makes the homepage tools panel opaque");
    await escape();
    await open();
    const offsets = [40, 5, 35, 0];
    const reversingDrag = await gesture("dialog[data-swipe-ignore] [data-drag-handle]", offsets, "touch");
    assert(
      reversingDrag.every((distance, index) => Math.abs(distance - offsets[index]) < 1),
      `With glass disabled on the homepage, the handle follows the finger back to its starting point (sampled ${reversingDrag.join(", ")})`,
    );
    await evaluate(`(() => {
      const back = history.back.bind(history);
      history.back = () => {
        window.finishMenuBack = () => {
          delete history.back;
          back();
        };
      };
    })()`);
    await gesture("dialog[data-swipe-ignore] [data-drag-handle]", 110, "touch");
    await waitFor("typeof window.finishMenuBack === 'function'");
    await evaluate("new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))");
    assert(
      await evaluate(
        "document.querySelector('dialog[data-swipe-ignore]').open && Math.abs(parseFloat(getComputedStyle(document.querySelector('dialog[data-swipe-ignore] .sheet')).translate.split(' ')[1]) - 110) < 1",
      ),
      "A released swipe holds its position until browser Back closes the drawer",
    );
    await evaluate("window.finishMenuBack()");
    await closed();
    await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
    await open();
    await gesture("dialog[data-swipe-ignore] .row", 110, "touch");
    await closed();
    assert(true, "Touch dismissal works with reduced motion");
    await open();
    await escape();
    assert(await evaluate("document.activeElement?.matches('[data-menu-trigger]')"), "Mobile Escape restores launcher focus");
  },
);
