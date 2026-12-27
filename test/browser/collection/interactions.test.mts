import data from "#static/kdm/catalog/data.json" with { type: "json" };
import { reviewIndex } from "#lib/catalog-view.ts";
import type { Catalog } from "#lib/types/index.ts";
import { runBrowser } from "../support/harness.mts";

type StoredRow = { contentId: string; state: { owned?: boolean } };

await runBrowser(
  { name: "collection", diagnostics: "document.body.innerText.slice(0,4000)" },
  async ({ base, send, reload, evaluate, waitFor, activate, assert, saveScreenshot, frames, viewport, settle, key }) => {
    const rows = async () => {
      const records = await evaluate<StoredRow[]>(
        `(async()=>{const db=await new Promise((r,j)=>{const q=indexedDB.open('guidepost');q.onsuccess=()=>r(q.result);q.onerror=()=>j(q.error)});try{return await new Promise((r,j)=>{const q=db.transaction('entries','readonly').objectStore('entries').getAll();q.onsuccess=()=>r(q.result);q.onerror=()=>j(q.error)})}finally{db.close()}})()`,
      );
      if (!Array.isArray(records)) throw new Error("Expected stored collection rows");
      return records;
    };
    const savedRows = async (matches: (rows: StoredRow[]) => boolean | undefined) => {
      let saved: StoredRow[] = [];
      await waitFor(async () => {
        saved = await rows();
        return matches(saved);
      });
      return saved;
    };
    const navigate = async (url: string) => {
      await send("Page.navigate", { url });
      const target = new URL(url);
      const query = new URLSearchParams(target.hash.split("?")[1]).get("q") ?? "";
      await waitFor(`document.querySelector('#catalog-search')?.value === ${JSON.stringify(query)}`);
      await waitFor("document.querySelector('article input[type=checkbox]:not(:disabled)') !== null");
    };
    const coreUrl = new URL("/kdm/collection/#/content?q=kingdom%20death%20monster", base).href;
    await viewport(1280);
    await navigate(new URL("/kdm/collection/#/content?q=dragon%20king%20expansion", base).href);
    await activate("Have Dragon King Expansion, Sim");
    await waitFor(`document.querySelector('.stat-value[aria-busy="false"]')?.title === 'Content $17.50'`);
    assert(await evaluate("document.querySelector('.total').innerText.trim() === '$18'"), "Only the headline rounds the $17.50 total");
    await evaluate("document.querySelector('.stat-value').focus()");
    await key("Enter");
    await waitFor("document.querySelector('dialog[open]')");
    assert(
      await evaluate(`(() => {
        const dialog = document.querySelector('dialog[open]');
        return dialog.querySelector('h2')?.innerText.trim() === 'Collection value' &&
          [...dialog.querySelectorAll('dt, dd')].map(node => node.innerText).join(' ') === 'Content $17.50 Total $17.50';
      })()`),
      "Value dialog shows the exact content and total amounts",
    );
    await settle("dialog[open]");
    await saveScreenshot("value-desktop.png");
    await key("Escape");
    await waitFor("!document.querySelector('dialog[open]') && document.activeElement === document.querySelector('.stat-value')");
    await viewport(390);
    await settle("dialog:has(.breakdown)");
    const valuePoint = await evaluate<{ x: number; y: number }>(`(() => {
      const button = document.querySelector('.stat-value');
      button.scrollIntoView({ block: 'center' });
      const rect = button.getBoundingClientRect();
      return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    })()`);
    await send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ ...valuePoint, id: 1 }] });
    await send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await waitFor("document.querySelector('dialog[open]')");
    await settle("dialog[open]");
    await saveScreenshot("value-mobile.png");
    await evaluate(
      "[...document.querySelectorAll('dialog[open] footer button')].find(button => button.textContent.trim() === 'Close').click()",
    );
    await waitFor("!document.querySelector('dialog[open]')");
    await viewport(1280);
    await activate("Remove ownership of Dragon King Expansion, Sim");
    await savedRows((records) => !records.length);
    await navigate(coreUrl);
    async function progress(label: string, expected: number) {
      const selector = `document.querySelector('input[aria-label="${label}"]').closest('.edition')`;
      await waitFor(`Math.abs(parseFloat(getComputedStyle(${selector}).getPropertyValue('--ownership-progress')) - ${expected}) < 0.1`);
      const settled = `(()=>{
      const row=${selector};
      const probe=document.createElement('div');
      row.append(probe);
      probe.style.borderImageSource='linear-gradient(to left, var(--grey-7) ${expected}%, var(--grey-8) 0)';
      const expected=getComputedStyle(probe).borderImageSource;
      probe.remove();
      return getComputedStyle(row).borderImageSource===expected && getComputedStyle(row).transitionProperty.includes('--ownership-progress');
    })()`;
      // The progress reaches its target before the temporary highlight finishes fading back to grey.
      await waitFor(settled);
      assert(await evaluate(settled), `Grey right-to-left animated progress at ${expected}%`);
    }
    await progress("Have Kingdom Death: Monster, 1.6", 0);
    await activate("Have Kingdom Death: Monster, 1.6");
    await evaluate("document.querySelector('.edition-detail:not(.inactive) details.contents summary').click()");
    await progress("Remove ownership of Kingdom Death: Monster, 1.6", 100);
    await waitFor(`document.querySelector('.stat-value[aria-busy="false"]')`);
    assert(
      await evaluate(
        "document.querySelector('.stat-value').title === 'Content ' + document.querySelector('.stat-value .total').innerText.trim()",
      ),
      "Content total tooltip matches the visible total",
    );
    await activate("View Kingdom Death: Monster, 1.3, includes gameplay");
    assert(
      await evaluate(
        "[...document.querySelectorAll('.edition-detail:not(.inactive) .included-owned')].some(e=>e.textContent.trim().startsWith('Owned:'))",
      ),
      "Other-edition labels use Owned text",
    );
    assert(
      await evaluate("[...document.querySelectorAll('input[type=checkbox]')].every(e=>!e.indeterminate)"),
      "Other-edition ownership does not draw minus indicators",
    );
    const partial = await evaluate<number>(
      "parseFloat(document.querySelector('input[aria-label=\"Have Kingdom Death: Monster, 1.3\"]').closest('.edition').style.getPropertyValue('--ownership-progress'))",
    );
    assert(typeof partial === "number" && partial > 0 && partial < 100, "Other editions count only matching contents toward progress");
    assert(
      await evaluate("document.querySelector('.edition-detail:not(.inactive) details.contents').open"),
      "Included contents stay open when editions change",
    );
    const initialScroll = await evaluate<number>("scrollY");
    for (const selector of [".edition.inspected", ".edition-detail:not(.inactive) .included-row"]) {
      const row = `document.querySelector(${JSON.stringify(selector)})`;
      const point = await evaluate<{ x: number; y: number }>(`(() => {
        const row = ${row};
        row.scrollIntoView({ block: 'center' });
        const { x, y, width, height } = row.getBoundingClientRect();
        return { x: x + width / 2, y: y + height / 2 };
      })()`);
      await send("Input.dispatchMouseEvent", { type: "mouseMoved", ...point });
      await waitFor(`${row}.matches(':hover')`);
      await settle(selector, false);
      assert(
        await evaluate(`(() => {
          const row = ${row};
          const fill = getComputedStyle(row).backgroundColor;
          return fill !== "rgba(0, 0, 0, 0)" && fill !== getComputedStyle(row.closest('article')).backgroundColor;
        })()`),
        `${selector} hover fill is distinct from the card background`,
      );
    }
    await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 0, y: 0 });
    await evaluate(`scrollTo({ top: ${initialScroll}, behavior: 'instant' })`);
    await frames();
    for (const width of [1280, 390]) {
      await viewport(width, 900, width === 390);
      await progress("Have Kingdom Death: Monster, 1.3", partial);
      await saveScreenshot(`collection-${width}.png`);
    }
    await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
    assert(
      await evaluate("getComputedStyle(document.documentElement).getPropertyValue('--duration-medium').trim()==='0s'"),
      "Reduced motion removes progress animation duration",
    );
    await send("Emulation.setEmulatedMedia", { features: [] });
    await evaluate(
      `document.querySelector('button[aria-label^="View Kingdom Death: Monster, 1.6, includes gameplay, Model scales: "]').click()`,
    );
    await frames();
    const includedCount = reviewIndex(data as Catalog).includedEditions("core", "1-6", false).length;
    const contentsSummary = "document.querySelector('.edition-detail:not(.inactive) .contents > summary .detail')";
    const butcherWishVisible = `getComputedStyle(document.querySelector('.edition-detail:not(.inactive) .wish[aria-label="Wishlist Butcher, Plastic"]')).visibility === 'visible'`;
    assert(!(await evaluate(butcherWishVisible)), "The wishlist heart is hidden when the core box supplies Butcher");
    await activate("Mark Butcher, Plastic missing");
    await waitFor(`${contentsSummary}?.textContent === '${includedCount - 1} of ${includedCount} owned'`);
    assert(await evaluate(butcherWishVisible), "The wishlist heart returns when Butcher is marked missing");
    assert(
      await evaluate("document.querySelector('input[aria-label=\"Remove ownership of Kingdom Death: Monster, 1.6\"]').checked"),
      "Missing component leaves product owned",
    );
    const coreBadge = "document.querySelector('button[aria-label=\"Ownership of Kingdom Death: Monster\"]')";
    await waitFor(`${coreBadge}.classList.contains('partial') && ${coreBadge}.getAttribute('aria-pressed') === 'true'`);
    await activate("Remove ownership of Kingdom Death: Monster, 1.6");
    await activate("Have Kingdom Death: Monster, 1.6");
    await waitFor(`${contentsSummary}?.textContent === '${includedCount} of ${includedCount} owned'`);
    assert(!(await evaluate(butcherWishVisible)), "The wishlist heart is hidden again when coverage is restored");
    await waitFor(`!${coreBadge}.classList.contains('partial')`);
    let saved = await savedRows((rows) => rows.length === 1 && rows[0].contentId === "core" && rows[0].state.owned);
    assert(
      saved.length === 1 && saved[0].contentId === "core" && saved[0].state.owned,
      "Rechecking restores contents and removes missing record",
    );
    await activate("Remove ownership of Kingdom Death: Monster, 1.6");
    await activate("Have Butcher, Plastic");
    await activate("Have Kingdom Death: Monster, 1.6");
    await activate("Remove ownership of Kingdom Death: Monster, 1.6");
    saved = await savedRows((rows) => rows.length === 0);
    assert(saved.length === 0, "Removing the product clears its included component and both empty records");
    await reload();
    await waitFor(
      "document.querySelector('input[aria-label=\"Have Kingdom Death: Monster, 1.6\"]:not(:disabled)') !== null && document.querySelector('.edition-detail:not(.inactive) details.contents summary') !== null",
    );
    await evaluate("document.querySelector('.edition-detail:not(.inactive) details.contents summary').click()");
    await waitFor("document.querySelector('input[aria-label=\"Have Butcher, Plastic\"]')?.checked === false");
    await activate("Have Butcher, Plastic");
    await waitFor("document.querySelector('input[aria-label=\"Mark Butcher, Plastic missing\"]')?.checked === true");
    saved = await savedRows((rows) => rows.some((r) => r.contentId === "butcher" && r.state.owned));
    assert(
      saved.some((r) => r.contentId === "butcher" && r.state.owned),
      "The component can be acquired separately after reload",
    );
    await activate("Mark Butcher, Plastic missing");
    await waitFor("document.querySelector('input[aria-label=\"Have Butcher, Plastic\"]')?.checked === false");
    assert(
      (await savedRows((rows) => rows.length === 0)).length === 0,
      "Unchecking a standalone component removes its empty record without a missing override",
    );
    for (const width of [1280, 390]) {
      await viewport(width, 900, width === 390);
      await navigate(new URL("/kdm/collection/", base).href);
      await evaluate("document.querySelectorAll('article')[80].scrollIntoView()");
      await waitFor("!document.querySelectorAll('article')[80].querySelector('.pending')");
      await frames();
      const height = await evaluate<number>("document.querySelectorAll('article')[80].getBoundingClientRect().height");
      await evaluate("scrollTo(0, 0); new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))");
      await evaluate("document.querySelector('.collapse-all').click()");
      await waitFor("document.querySelectorAll('article')[80].querySelector('.card-body').hidden");
      await frames();
      await evaluate("document.querySelector('.collapse-all').click()");
      await waitFor("!document.querySelectorAll('article')[80].querySelector('.card-body').hidden");
      await frames();
      assert(
        Math.abs((await evaluate<number>("document.querySelectorAll('article')[80].getBoundingClientRect().height")) - height) < 1,
        `Offscreen card retains its expanded height after collapse and expand at ${width}px`,
      );
    }
    const category = (name: string) =>
      `[...document.querySelectorAll('.categories button')].find(e => e.textContent.trim() === ${JSON.stringify(name)})`;
    const search = async (value: string) => {
      await evaluate("document.querySelector('#catalog-search').focus(); document.querySelector('#catalog-search').select()");
      await send("Input.insertText", { text: value });
    };
    await viewport(390, 900, true);
    await navigate(new URL("/kdm/collection/#/accessories?q=dice&tag=dice", base).href);
    await waitFor(
      `${category("Accessories")}.getAttribute('aria-pressed') === 'true' && document.querySelector('#catalog-search').value === 'dice'`,
    );
    assert(
      await evaluate("location.search === '' && document.querySelector('.active-tag')?.textContent.trim() === 'dice'"),
      "Hash deep link restores category, search, and tags",
    );
    await evaluate("document.querySelector('.active-tag').click()");
    await search("black dice");
    await waitFor("location.hash === '#/accessories?q=black+dice'");
    assert(await evaluate("document.activeElement.id === 'catalog-search'"), "Search hash updates retain focus");
    await evaluate(`${category("Content")}.click()`);
    await waitFor("location.hash === '#/content?q=black+dice'");
    await evaluate("document.querySelector('.clear-text').click()");
    await waitFor("location.hash === ''");
    assert(await evaluate("location.search === ''"), "Clearing the default content view removes the hash");
    await evaluate("location.hash = '/bundles'");
    await waitFor(`${category("Bundles")}.getAttribute('aria-pressed') === 'true'`);
    await evaluate("location.hash = '/homebrew'");
    await waitFor(`${category("Homebrew")}.getAttribute('aria-pressed') === 'true'`);
    await evaluate("history.back()");
    await waitFor(`${category("Bundles")}.getAttribute('aria-pressed') === 'true'`);
    await evaluate("history.forward()");
    await waitFor(`${category("Homebrew")}.getAttribute('aria-pressed') === 'true'`);
    await activate("Open menu");
    await waitFor("document.querySelector('dialog[data-swipe-ignore]')?.open");
    await evaluate(`${category("Accessories")}.click()`);
    await waitFor(`${category("Accessories")}.getAttribute('aria-pressed') === 'true'`);
    if (await evaluate("document.querySelector('dialog[data-swipe-ignore]')?.open")) await activate("Close menu");
    await waitFor("!document.querySelector('dialog[data-swipe-ignore]')?.open");
    assert(
      await evaluate("location.hash === '#/accessories' && document.querySelector('#catalog-search').value === ''"),
      "Menu dismissal retains the latest collection hash",
    );
    await evaluate("document.querySelector('.stat-owned').click()");
    await waitFor("document.querySelector('.stat-owned').getAttribute('aria-pressed') === 'true'");
    assert(await evaluate("location.hash === '#/accessories'"), "Ownership filtering stays out of the URL");
    await saveScreenshot("collection-hash.png");
    await evaluate("document.querySelector('.stat-owned').click()");
    await waitFor("document.querySelector('.stat-owned').getAttribute('aria-pressed') === 'false'");
    const card = (id: string) => `document.getElementById(${JSON.stringify(`card-body-${id}`)})?.closest('article')`;
    const disciple = card("disciple-of-the-witch-6");
    const disciples = card("set-disciples-of-the-witch");
    const label = data.content["disciple-of-the-witch-6"].editions.find((edition) => edition.id === "plastic")?.label;
    if (!label) throw new Error("Expected a label for the plastic Disciple of the Witch fixture");
    await viewport(590, 900, false);
    await navigate(new URL("/kdm/collection/#/content?q=disciple%20of%20the%20witch", base).href);
    await waitFor(`${disciples} !== undefined`);
    await evaluate(`${disciples}.scrollIntoView()`);
    const setOwned = `${disciples}.querySelector('.editions input[type=checkbox]')`;
    await waitFor(`${setOwned} && !${setOwned}.disabled`);
    await evaluate(`${setOwned}.click()`);
    await waitFor(`${setOwned}.checked`);
    const component = `${disciples}.querySelector('.contents input[aria-label*="Disciple of the Witch 6,"]')`;
    await evaluate(`${disciples}.querySelector('.contents summary').click()`);
    await waitFor(`${component}?.checked===true`);
    await evaluate(`${component}.click()`);
    await waitFor(`${component}?.checked===false`);
    await evaluate(`${component}.click()`);
    await waitFor(`${component}?.checked===true`);
    await evaluate(`${disciple}.scrollIntoView()`);
    await saveScreenshot("disciples-component-restored.png");
    const owned = `${disciple}.querySelector('input[aria-label=${JSON.stringify(`Remove ownership of Disciple of the Witch 6, ${label}`)}]')`;
    assert(await evaluate(`${owned}?.checked`), "Rechecking an included Disciple restores its individual ownership checkbox");
    for (const width of [590, 390, 1280]) {
      await viewport(width, 900, width === 390);
      await evaluate(`${disciple}.scrollIntoView(); new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))`);
      assert(
        await evaluate(
          `(()=>{const e=${disciple}.querySelector('.edition-summary:not(.inactive)');const b=e.querySelector('.badges').getBoundingClientRect();return !e.querySelector('.edition-value') && Math.abs(b.right-e.getBoundingClientRect().right)<1})()`,
        ),
        `Included-only edition has no price and Models only badge stays right at ${width}px`,
      );
      await saveScreenshot(`disciples-after-${width}.png`);
    }
    await evaluate(`${setOwned}.click()`);
    await waitFor(`${setOwned}.checked===false`);
    await evaluate(`${setOwned}.click()`);
    await waitFor(`${setOwned}.checked===true`);
    assert(
      await evaluate(`${disciple}.querySelectorAll('.edition').length===3`),
      "Disciples have one Plastic edition after acquiring the set",
    );
    assert(await evaluate(`${owned}?.checked`), "Rechecking the set owns the canonical Plastic model");

    await saveScreenshot("ownership.png");

    for (const width of [1280, 390]) {
      await viewport(width, 900, width === 390);
      await send("Page.navigate", { url: "about:blank" });
      await waitFor("location.href === 'about:blank'");
      await navigate(new URL("/kdm/collection/", base).href);
      await evaluate("document.querySelector('.tag-heading').click()");
      const allTags = "document.querySelector('button[aria-controls=all-tags]')";
      await waitFor(`${allTags} && document.querySelector('.tag-cloud')`);
      await evaluate(`${allTags}.focus(); ${allTags}.click()`);
      await waitFor(`${allTags}.getAttribute('aria-expanded') === 'true' && document.querySelector('#all-tags .tag-list')`);
      assert(
        await evaluate(`!document.querySelector('.tag-cloud') && document.activeElement === ${allTags} &&
          Math.abs(${allTags}.getBoundingClientRect().width - document.querySelector('#all-tags').getBoundingClientRect().width) < 1`),
        `All tags replaces the cloud with a full-width toggle that retains focus at ${width}px`,
      );
      await saveScreenshot(`collection-all-tags-${width}.png`);
      await evaluate(`${allTags}.click()`);
      await waitFor(`document.querySelector('.tag-cloud') && ${allTags}.getAttribute('aria-expanded') === 'false'`);
    }
  },
);
