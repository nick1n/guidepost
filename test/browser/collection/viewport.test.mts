import { runBrowser } from "../support/harness.mts";

await runBrowser(
  { name: "collection-viewport", diagnostics: "({ height: innerHeight, scrollHeight: document.documentElement.scrollHeight })" },
  async ({ base, send, reload, viewport, waitFor, evaluate, assert, saveScreenshot, frames }) => {
    await viewport(300, 640);
    await send("Page.navigate", { url: new URL("/kdm/collection/#/content?q=deathmas%20-%20cockroach%20queen", base).href });
    await waitFor("document.querySelector('.edition .model-scale') && document.querySelector('.edition .run')");
    await evaluate("document.fonts.ready");
    for (const [width, expected] of [
      [330, "KD:M collection tracker"],
      [331, "Kingdom Death: Monster collection tracker"],
    ] as const) {
      await viewport(width);
      assert(
        await evaluate(
          `Array.from(document.querySelectorAll('main > header p')).some(p => p.getClientRects().length > 0 && getComputedStyle(p).visibility !== 'hidden' && p.innerText === ${JSON.stringify(expected)})`,
        ),
        "Header text matches the viewport at " + width + "px",
      );
    }
    for (const width of [280, 320, 390, 639]) {
      await viewport(width);
      assert(
        await evaluate(`(() => {
          const owned = document.querySelector('.stat-owned strong');
          const total = document.querySelector('.stats .total');
          const wishlist = document.querySelector('.stat-wishlist strong');
          const ownedIcon = document.querySelector('.stat-owned .stat-icon');
          const wishlistIcon = document.querySelector('.stat-wishlist .stat-icon');
          const nodes = [owned, total, wishlist];
          const original = nodes.map(node => Array.from(node.childNodes));
          try {
            owned.textContent = '999';
            total.textContent = '$99,999';
            wishlist.textContent = '999';
            const rects = [owned, ownedIcon, total, wishlistIcon, wishlist].map(node => node.getBoundingClientRect());
            const left = owned.closest('button').getBoundingClientRect();
            const right = wishlist.closest('button').getBoundingClientRect();
            return rects.every(rect => rect.width > 0 && rect.height > 0) &&
              Math.abs(rects[0].left - left.left - parseFloat(getComputedStyle(owned.closest('button')).paddingLeft)) < 1 &&
              Math.abs(right.right - rects[4].right - parseFloat(getComputedStyle(wishlist.closest('button')).paddingRight)) < 1 &&
              nodes.every(node => node.offsetHeight <= Math.ceil(parseFloat(getComputedStyle(node).lineHeight))) &&
              [...document.querySelectorAll('.stats > *')].every(cell => cell.scrollWidth <= cell.clientWidth) &&
              rects.every((rect, index) => !index || rect.left >= rects[index - 1].right) &&
              Math.max(...rects.map(rect => rect.top)) < Math.min(...rects.map(rect => rect.bottom));
          } finally {
            nodes.forEach((node, index) => node.replaceChildren(...original[index]));
          }
        })()`),
        "Mobile totals fit on one row at " + width + "px",
      );
    }
    const sortButton = `document.querySelector('.search-actions button[aria-label^="Sort order"]')`;
    for (const width of [390, 1280]) {
      await viewport(width);
      assert(
        await evaluate(`['.tag-heading', '.sort-button', '.stat-owned', '.stat-wishlist'].every(selector => {
          const button = document.querySelector(selector);
          const label = button?.querySelector('.action-label');
          const icon = button?.querySelector('.control-icon');
          const visible = element => !!element && element.getClientRects().length > 0 && getComputedStyle(element).visibility !== 'hidden';
          return visible(icon) && visible(label) === ${width === 1280};
        })`),
        "Action labels and icons have the expected visibility at " + width + "px",
      );
    }
    for (const width of [390, 639, 640, 1280]) {
      await viewport(width);
      assert(
        await evaluate(`(() => {
          const tag = document.querySelector('.tag-chevron');
          const card = document.querySelector('.card-chevron');
          const tagVisible = !!tag && tag.getClientRects().length > 0 && getComputedStyle(tag).visibility !== 'hidden';
          return !!card && tagVisible === ${width >= 640} && card.offsetWidth === ${width >= 640 ? 24 : 16};
        })()`),
        "Chevron visibility and size match the viewport at " + width + "px",
      );
      assert(
        await evaluate(`(() => {
          const buttons = [...document.querySelectorAll('.search-actions button')];
          const rects = buttons.map(button => button.getBoundingClientRect());
          return buttons.length === 3 && rects.every((rect, i) => {
            if (rect.width < 44 || rect.height < 44) return false;
            if (!i) return true;
            const gap = rect.left - rects[i - 1].right;
            const border = parseFloat(getComputedStyle(buttons[i]).borderLeftWidth);
            return ${width < 640} ? border > 0 && gap === -border : gap > 0;
          });
        })()`),
        "Search action hit areas and spacing match the viewport at " + width + "px",
      );
      if (width === 639) {
        const { x, y } = await evaluate<{ x: number; y: number }>(`(() => {
          const rect = ${sortButton}.getBoundingClientRect();
          return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
        })()`);
        await send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
        await frames();
        assert(
          await evaluate(`(() => {
            const button = ${sortButton};
            const rect = button.getBoundingClientRect();
            return [rect.left + 1, rect.right - 1].every(x => document.elementFromPoint(x, ${y}) === button);
          })()`),
          "Hovered sort button paints both shared borders above its neighbors",
        );
      }
    }
    await viewport(300, 640);
    const icons = new Set<string>();
    await evaluate(`${sortButton}.focus()`);
    for (const label of ["Gameplay first", "Newest first", "Upcoming", "Oldest first", "A to Z", "Z to A"]) {
      const { title, icon, focused } = await evaluate<{ title: string; icon: string; focused: boolean }>(`(() => {
        const button = ${sortButton};
        return { title: button.title, icon: getComputedStyle(button.querySelector("span:first-child")).maskImage, focused: document.activeElement === button };
      })()`);
      assert(focused && title === label && icon !== "none" && !icons.has(icon), "Distinct sort icon and focus for " + label);
      icons.add(icon);
      await evaluate(`${sortButton}.click()`);
      await frames();
    }
    assert(await evaluate(`${sortButton}.title === "Gameplay first"`), "Sorting cycles back to gameplay");
    assert(await evaluate("!location.hash.includes('sort=')"), "Gameplay leaves the default sort out of the URL");
    await evaluate(`${sortButton}.click()`);
    await waitFor("location.hash.includes('sort=newest')");
    await reload();
    await waitFor(`${sortButton}?.title === "Newest first" && document.querySelector('.edition .run')`);
    assert(
      await evaluate("document.querySelector('#catalog-search').value === 'deathmas - cockroach queen'"),
      "Reload restores sort and search together",
    );
    await evaluate("document.fonts.ready");
    assert(
      await evaluate(`Array.from(document.querySelectorAll('.edition')).every(row => {
        const name = row.querySelector('.edition-name');
        const shop = row.querySelector('.shop-actions');
        const labels = name.querySelectorAll('.edition-title, .edition-meta');
        return row.scrollWidth <= row.clientWidth + 1 &&
          (!shop || shop.getBoundingClientRect().top >= name.getBoundingClientRect().bottom) &&
          Array.from(labels).every(label => label.offsetHeight <= Math.ceil(parseFloat(getComputedStyle(label).lineHeight)));
      })`),
      "Narrow Deathmas rows keep labels intact and shop controls below them",
    );
    await send("Page.navigate", { url: new URL("/kdm/collection/#/content?q=male%20fighter", base).href });
    await waitFor("!!document.querySelector('.edition:has(.shop-listing):has(.model-scale):has(.gameplay-icon)')");
    for (const width of [280, 360, 390, 1280]) {
      await viewport(width);
      assert(
        await evaluate(`Array.from(document.querySelectorAll('.edition')).every(row => {
          const icons = ['.shop', '.shop-listing span', '.model-scale svg', '.gameplay-icon'].map(selector => row.querySelector(selector)?.getBoundingClientRect());
          if (icons.some(rect => !rect)) return false;
          const spine = row.querySelector('.model-scale path').getBoundingClientRect();
          const centers = [...icons, spine].map(rect => rect.top + rect.height / 2);
          return Math.max(...centers) - Math.min(...centers) < 0.1 &&
            icons.every((rect, index) => !index || rect.left >= icons[index - 1].right);
        })`),
        "Ruler sits between listing and gameplay icons at " + width + "px",
      );
    }

    const query = "woe white speaker";
    const filtered = new URL(`/kdm/collection/#/content?q=${encodeURIComponent(query)}`, base).href;
    for (const [width, height] of [
      [519, 1100],
      [1280, 800],
    ]) {
      await viewport(width, height, false);
      await send("Page.navigate", { url: filtered });
      await waitFor(`document.querySelector('#catalog-search')?.value === ${JSON.stringify(query)}
        && document.querySelectorAll('article').length === 1
        && document.querySelector('article input[type=checkbox]:not(:disabled)')`);
      await evaluate("document.fonts.ready");
      assert(
        await evaluate("document.documentElement.scrollHeight <= innerHeight"),
        "Short filtered collection has no vertical overflow at " + width + "px",
      );
      await saveScreenshot("filtered-" + width + ".png");
      await evaluate("location.hash = ''");
      await waitFor("document.querySelectorAll('article').length > 10");
      assert(
        await evaluate(`(() => {
          const search = document.querySelector('#catalog-search');
          const shortcut = document.querySelector('.shortcut');
          return search.value === '' && !!shortcut && (shortcut.getClientRects().length > 0 && getComputedStyle(shortcut).visibility !== 'hidden') === ${width === 1280};
        })()`),
        "Empty search shortcut has the expected visibility at " + width + "px",
      );
      assert(await evaluate("document.documentElement.scrollHeight > innerHeight"), "Full catalog still scrolls at " + width + "px");

      await evaluate("location.hash = '/content'");
      await waitFor("document.querySelector('[data-category=content]:not([hidden]) .show-more')");
      await evaluate(`
        scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' });
        new Promise(resolve => setTimeout(resolve, 250))
      `);
      const scrollBefore = await evaluate<number>("scrollY");
      const countBefore = await evaluate<number>("document.querySelectorAll('[data-category=content] article').length");
      await evaluate(`(() => {
        const button = document.querySelector('[data-category=content] .show-more');
        button.focus({ preventScroll: true });
        button.click();
      })()`);
      await waitFor(`document.querySelectorAll('[data-category=content] article').length > ${countBefore}`);
      await evaluate("new Promise(resolve => setTimeout(resolve, 250))");
      const scrollAfter = await evaluate<number>("scrollY");
      assert(
        Math.abs(scrollAfter - scrollBefore) <= 1,
        `Loading more preserves scroll at ${width}px (before ${scrollBefore}, after ${scrollAfter})`,
      );
    }
  },
);
