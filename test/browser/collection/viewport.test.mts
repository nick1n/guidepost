import { runBrowser } from "../support/harness.mts";

await runBrowser(
  { name: "collection-viewport", diagnostics: "({ height: innerHeight, scrollHeight: document.documentElement.scrollHeight })" },
  async ({ base, send, viewport, waitFor, evaluate, assert, saveScreenshot }) => {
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
