import { runBrowser } from "./support/harness.mts";

await runBrowser(
  { name: "showdown", diagnostics: "document.querySelector('footer')?.innerText" },
  async ({ base, send, viewport, evaluate, frames, waitFor, assert, activate, activateMenuButton }) => {
    const tap = async (selector: string) => {
      const point = await evaluate<{ x: number; y: number }>(`(() => {
        const rect = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();
        return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
      })()`);
      await send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point] });
      await send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      await frames();
    };
    await viewport(390, 844);
    await send("Page.navigate", { url: new URL("/kdm/previews/showdown4/", base).href });
    await waitFor("document.querySelector('.advance') && document.documentElement.hasAttribute('data-glass')");
    const survivor = ".roster-button:nth-child(2)";
    await tap(survivor);
    await tap(survivor);
    assert(await evaluate("!document.querySelector('.turn-action').disabled"), "Reselecting a survivor preserves Dodge");
    await tap(".roster-button:first-child");
    await tap(".advance");
    await waitFor(`document.querySelector('${survivor}').hasAttribute('aria-current')`);
    assert(
      await evaluate("document.elementFromPoint(innerWidth/2, 40)?.closest('.panel') === document.querySelectorAll('.panel')[1]"),
      "Starting the survivor phase brings the ready survivor into view",
    );

    await tap(".advance");
    await viewport(1440, 844);
    await frames();
    await evaluate("document.querySelector('.workspace').scrollBy({ left: innerWidth, behavior: 'instant' })");
    await waitFor(`document.querySelector('${survivor}').hasAttribute('aria-current')`);
    await tap(".sections-button");
    assert(
      await evaluate("document.querySelectorAll('.panel')[1].querySelector('.section .toggle').getAttribute('aria-expanded') === 'true'"),
      "After scrolling White Lion offscreen, expand acts on the visible survivor",
    );

    const openSettings = async () => {
      const isOpen = await evaluate("document.querySelector('dialog[data-swipe-ignore]')?.open");
      if (!isOpen) await activate("Open menu");
      if (!(await evaluate("Boolean(document.querySelector('dialog[data-swipe-ignore] .lightness-fields'))"))) {
        await activateMenuButton("Site settings");
      }
    };
    await openSettings();
    for (const width of [390, 1440]) {
      await viewport(width, 844);
      await frames();
      const stable = await evaluate<boolean>(`(async () => {
        const body = document.querySelector('dialog[data-swipe-ignore] .body');
        const content = body.querySelector('.content');
        const summary = [...body.querySelectorAll('summary')].find(element => element.textContent.includes('Quick view key'));
        const width = content.getBoundingClientRect().width;
        for (const open of [true, false]) {
          summary.click();
          if (summary.parentElement.open !== open) return false;
          for (let frame = 0; frame < 20; frame++) {
            if (body.offsetHeight !== body.clientHeight || Math.abs(content.getBoundingClientRect().width - width) >= 1) return false;
            await new Promise(requestAnimationFrame);
          }
        }
        return true;
      })()`);
      assert(stable, `Quick view key keeps the drawer free of horizontal scrollbars and content shifts at ${width}px`);
    }
    await activateMenuButton("Brighten Zachary");
    await evaluate(`(() => {
      const menu = document.querySelector('dialog[data-swipe-ignore]');
      menu.querySelector('.preferences input[type=radio][value=compact]').labels[0].click();
      menu.querySelector('input[type=radio][value=center]').labels[0].click();
      const sliders = menu.querySelectorAll('.lightness-fields input');
      for (const [index, value] of [40, 65, 90].entries()) {
        sliders[index].valueAsNumber = value;
        sliders[index].dispatchEvent(new Event('input', { bubbles: true }));
      }
    })()`);
    await waitFor(`new Promise((resolve, reject) => {
      const request = indexedDB.open('guidepost');
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const transaction = db.transaction('preferences');
        const row = transaction.objectStore('preferences').get('showdown');
        const app = transaction.objectStore('preferences').get('app');
        transaction.oncomplete = () => {
          db.close();
          const saved = row.result;
          resolve(app.result?.density === 'compact' && saved?.density === undefined && saved?.snap === 'center' && saved.brightenZachary &&
            saved.borderLightness === 40 && saved.foregroundLightness === 65 && saved.backgroundLightness === 90);
        };
        transaction.onerror = () => reject(transaction.error);
      };
    })`);

    await send("Page.navigate", { url: new URL("/kdm/previews/showdown2/", base).href });
    await waitFor(`(() => {
      const showdown = document.querySelector('main.showdown.folio');
      return showdown?.dataset.density === 'compact' && document.documentElement.dataset.density === 'compact' &&
        showdown.dataset.snap === 'center' && showdown.style.getPropertyValue('--stat-border-lightness') === '40%' &&
        showdown.style.getPropertyValue('--stat-foreground-lightness') === '65%' &&
        showdown.style.getPropertyValue('--stat-background-lightness') === '90%';
    })()`);
    await openSettings();
    assert(
      await evaluate(
        "[...document.querySelectorAll('dialog[data-swipe-ignore] button[aria-pressed=true]')].some(button => button.textContent.trim() === 'Brighten Zachary')",
      ),
      "Interface density and Showdown settings survive a fresh page load in a different theme",
    );

    await activateMenuButton("Delete saved data…");
    const deleteDataOnly =
      "[...document.querySelectorAll('dialog[open] button')].find(button => button.textContent.trim() === 'Delete saved data only')";
    await waitFor(deleteDataOnly);
    await evaluate(`${deleteDataOnly}.click()`);
    await waitFor(`(() => {
      const showdown = document.querySelector('main.showdown.folio');
      return showdown?.dataset.density === 'default' && document.documentElement.dataset.density === 'default' &&
        showdown.dataset.snap === 'free' && showdown.style.getPropertyValue('--stat-border-lightness') === '72%' &&
        showdown.style.getPropertyValue('--stat-foreground-lightness') === '95%' &&
        showdown.style.getPropertyValue('--stat-background-lightness') === '38%';
    })()`);
    await openSettings();
    assert(
      await evaluate(
        "[...document.querySelectorAll('dialog[data-swipe-ignore] button[aria-pressed=false]')].some(button => button.textContent.trim() === 'Brighten Zachary')",
      ),
      "Resetting saved data restores the app density and Showdown display defaults",
    );
  },
);
