import { runBrowser } from "./support/harness.mts";

await runBrowser(
  { name: "lantern", diagnostics: "document.querySelector('main')?.innerText.slice(0, 4000)" },
  async ({ base, send, viewport, frames, waitFor, evaluate, assert, activate, activateMenuButton }) => {
    const waitForDemo = async () => {
      await waitFor(
        `location.pathname.endsWith('/kdm/previews/showdown5/') && document.querySelector('[data-do=resolve]:enabled') && document.querySelector('.crest img')?.naturalWidth > 0`,
      );
      await evaluate("document.fonts.ready");
    };

    await viewport(320, 640);
    await send("Page.navigate", { url: new URL("/kdm/previews/showdown5", base).href });
    await waitForDemo();
    assert(
      await evaluate(`document.fonts.check('20px "KD Icons"')`),
      "Draft 5 opens directly with the interactive controls, crest and icon font",
    );

    for (const [width, height] of [
      [320, 640],
      [390, 844],
    ]) {
      await viewport(width, height);
      await frames();
      assert(
        await evaluate(`(() => {
          const people = [...document.querySelectorAll('.roster-list .person:enabled')];
          return people.length === 4 && people.every(person => {
            const r = person.getBoundingClientRect();
            return r.width > 0 && r.height > 0 && r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight;
          });
        })()`),
        `All four survivors are available at ${width}x${height}`,
      );
    }

    await evaluate("document.querySelector('[data-do=resolve][data-n=\"1\"]').click()");
    await waitFor(
      "document.querySelector('.life strong').textContent === '5' && document.querySelector('.name').textContent.trim() === 'Lucy'",
    );
    await activate("Undo");
    assert(
      await evaluate(
        "document.querySelector('.life strong').textContent === '6' && document.querySelector('.name').textContent.trim() === 'Erza'",
      ),
      "Undo restores the previous survivor and monster life",
    );

    await send("Page.navigate", { url: new URL("/kdm/start/", base).href });
    await waitFor("document.querySelector('#showdown-previews') && document.documentElement.hasAttribute('data-glass')");
    await evaluate("[...document.querySelectorAll('nav a')].find(a => a.textContent.includes('Showdown draft 5')).click()");
    await waitForDemo();
    assert(true, "Quick Start opens the interactive demo directly");

    await viewport(1440, 900);
    await send("Page.navigate", { url: new URL("/kdm/previews/showdown4/", base).href });
    await waitFor("document.querySelector('main.showdown') && document.documentElement.hasAttribute('data-glass')");
    await activate("Open menu");
    await activateMenuButton("Site settings");
    await waitFor(`document.querySelector('nav[aria-label="Showdown themes"]')`);
    await evaluate(
      `[...document.querySelectorAll('nav[aria-label="Showdown themes"] a')].find(a => a.textContent.trim() === "Lantern").click()`,
    );
    await waitForDemo();
    assert(
      await evaluate(`document.querySelector('.roster').getBoundingClientRect().right <= document.querySelector('.action').getBoundingClientRect().left &&
        document.querySelector('.action').getBoundingClientRect().right <= document.querySelector('.health').getBoundingClientRect().left`),
      "The Lantern theme opens the three-column desktop demo",
    );
  },
);
