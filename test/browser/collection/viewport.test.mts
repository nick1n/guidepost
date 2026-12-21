import { runBrowser } from "../support/harness.mts";

await runBrowser(
  { name: "collection-viewport", diagnostics: "({ height: innerHeight, scrollHeight: document.documentElement.scrollHeight })" },
  async ({ base, send, viewport, waitFor, evaluate, assert, saveScreenshot }) => {
    await viewport(300, 640);
    await send("Page.navigate", { url: new URL("/kdm/collection/#/content?q=deathmas%20-%20cockroach%20queen", base).href });
    await waitFor("document.querySelector('.edition .model-scale') && document.querySelector('.edition .run')");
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
