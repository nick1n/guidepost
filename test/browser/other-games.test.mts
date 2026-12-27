import { runBrowser } from "./support/harness.mts";

await runBrowser(
  { name: "other-games", diagnostics: "({path: location.pathname, text: document.body.innerText})" },
  async ({ base, send, waitFor, evaluate, viewport, assert, saveScreenshot, frames, settle }) => {
    await viewport(390, 844);
    await send("Page.navigate", { url: base.href });
    await waitFor("document.querySelector('.landing.is-ready')");
    await settle(".landing nav");
    await evaluate(`document.querySelector('a[href$="/heat/legends"]').click()`);
    await waitFor(
      "document.querySelector('main button')?.innerText === 'Shuffle' && document.querySelector('main img')?.naturalWidth === 15220",
    );
    await viewport(390, 844);
    await frames();
    await saveScreenshot("legends-start.png");
    const tap = async (x: number, y: number) => {
      await send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
      await send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      await frames();
    };
    await tap(195, 660);
    await tap(195, 175);
    const current = "document.querySelector('main img:not([hidden])')";
    await waitFor(current + "?.naturalWidth");
    const cardStatus = "document.querySelector('main [role=status]')?.textContent.trim()";
    const timer = "document.querySelector('main [role=timer]')?.textContent.trim()";
    assert(await evaluate(`${cardStatus} === 'Card 1 of 10'`), "The first draw announces Card 1 of 10");
    const cardFits = `(() => {
      const box = ${current}.getBoundingClientRect();
      return box.width>0 && box.height>0 && box.left>=0 && box.top>=0 && box.right<=innerWidth && box.bottom<=innerHeight;
    })()`;
    assert(await evaluate(cardFits), "The entire rotated card fits on a phone");
    await saveScreenshot("legends-portrait.png");
    const frame = `getComputedStyle(${current}).objectPosition`;
    const first = await evaluate<string>(frame);
    await waitFor(`${timer} && ${timer} !== '0s'`);
    await tap(195, 175);
    assert((await evaluate(frame)) !== first && (await evaluate(`${timer} === '0s'`)), "Drawing changes cards and resets the timer");
    await tap(195, 660);
    assert((await evaluate(frame)) === first, "Prev restores the previous card");
    assert(await evaluate(`${cardStatus} === 'Card 1 of 10'`), "Prev announces Card 1 of 10");
    await viewport(1280, 800);
    await frames();
    assert(await evaluate(cardFits), "The entire card fits on desktop");
    await saveScreenshot("legends-wide.png");
    const descriptions = [await evaluate<string>(current + ".alt")];
    const seen = new Set([first]);
    for (let i = 1; i < 10; i++) {
      await tap(960, 400);
      seen.add(await evaluate<string>(frame));
      descriptions.push(await evaluate<string>(current + ".alt"));
    }
    const diamondsBySpeed = [0, 0, 1, 1, 1, 2, 2, 2, 3, 3];
    assert(
      new Set(descriptions).size === 10 &&
        descriptions.every((description) => {
          const helmets = [...description.matchAll(/\b(\w+) (1\d), diamond (\d)\b/g)];
          return (
            helmets.length === 10 &&
            new Set(helmets.map(([, color]) => color)).size === 10 &&
            helmets.every(([, , speed, diamond], i) => Number(speed) === 10 + i && Number(diamond) === diamondsBySpeed[i])
          );
        }),
      "Each Legends card describes ten distinct helmets, their speeds and diamonds",
    );
    assert(
      seen.size === 10 && (await evaluate("document.querySelector('main button:last-child').innerText === 'End'")),
      "All ten Legends cards appear once before End",
    );
    assert(await evaluate(`${cardStatus} === 'Card 10 of 10'`), "The last draw announces Card 10 of 10");
    await tap(960, 400);
    assert(
      await evaluate(`document.querySelector('main button').innerText === 'Shuffle' && ${cardStatus} === ''`),
      "End returns to the start and clears the card position",
    );
  },
);
