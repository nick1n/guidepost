import { runBrowser } from "./support/harness.mts";

await runBrowser(
  { name: "tracks-records", diagnostics: "JSON.stringify({url:location.href,text:document.body.innerText})" },
  async ({ base, send, waitFor, activate, activateMenuButton, evaluate, assert, settle, saveScreenshot, viewport }) => {
    const primary = "document.querySelector('[data-tracks-primary]:enabled')";
    const action = async (text: string) => {
      const button = `[...document.querySelectorAll("dialog[open] button:enabled")].find(b=>b.textContent.trim()===${JSON.stringify(text)})`;
      await waitFor(button);
      await evaluate(button + ".click()");
    };
    await send("Page.navigate", { url: new URL("/kdm/hunt/#/tracks", base).href });
    await waitFor("document.querySelector('.settings:enabled')");
    await evaluate("document.querySelector('.settings').click()");
    await waitFor("document.querySelector('input[id$=\"-pack4\"]')");
    // With top insertion, Pack 3 puts 78A, 76A and 69A first on The Unknown Way.
    await evaluate("window.originalRandom=Math.random;Math.random=()=>0;document.querySelector('input[id$=\"-pack3\"]').click()");
    await activateMenuButton("Apply");
    await waitFor("document.body.innerText.includes('Deck settings saved.')");
    await activate("Back to menu");
    await activate("Close menu");
    await waitFor("!document.querySelector('dialog[open]')");
    await evaluate("document.querySelector('button.deck[data-track=unknown]').click()");
    for (const code of ["78A", "76A", "69A"]) {
      await activate("Draw from The Unknown Way");
      await waitFor(`location.hash==='#/tracks/${code}'`);
      await activate("Face-down card. Flip card");
      await settle(".stage");
      if (code !== "69A") {
        await waitFor(`${primary}?.textContent.includes('Resolve')`);
        await evaluate(primary + ".click()");
        if (code === "76A") {
          await action("Add 000 Dream Spectre to The Unknown Way");
          await activate("Draw from The Unknown Way");
          await activate("Face-down card. Flip card");
          await waitFor(`location.hash==='#/tracks/000' && ${primary}?.textContent.includes('Resolve')`);
          await evaluate(primary + ".click()");
          await waitFor("document.querySelector('dialog[open]')?.innerText.includes('Place in')");
          assert(
            !(await evaluate(`[...document.querySelectorAll('dialog[open] button')].some(b=>b.textContent.trim()==='No change')`)),
            "Dream Spectre requires a destination",
          );
          await action("1-4 Place in The Beaten Path");
          await waitFor(`${primary}?.textContent.includes('Draw')`);
          await activate("Undo");
          await waitFor(`location.hash==='#/tracks/000' && ${primary}?.textContent.includes('Resolve')`);
          await activate("Undo");
          await waitFor(`location.hash==='#/tracks/000' && ${primary}?.textContent.includes('Draw')`);
          await activate("Undo");
          await waitFor(`location.hash==='#/tracks/76A' && ${primary}?.textContent.includes('Draw')`);
          await activate("Undo");
          await waitFor(`location.hash==='#/tracks/76A' && ${primary}?.textContent.includes('Resolve')`);
          await evaluate(primary + ".click()");
        }
        await action("No change");
        await waitFor(`${primary}?.textContent.includes('Draw')`);
      }
    }
    await waitFor(`${primary}?.textContent.includes('Resolve')`);
    await settle(".stage");
    await send("Page.reload");
    await waitFor(
      `!window.originalRandom && ${primary}?.textContent.includes('Resolve') && document.querySelector('.stage button.card:enabled')`,
    );
    await settle(".stage");
    await saveScreenshot("time-lapse.png");
    const count = "Number(document.querySelector('.selection .count').textContent)";
    const before = Number(await evaluate(count));
    await evaluate(primary + ".click()");
    await waitFor("document.querySelector('dialog[open] .events h3')");
    await settle("dialog[open]");
    for (const width of [375, 1024]) {
      await viewport(width, 760, width === 375);
      await settle("dialog[open]");
      assert(
        await evaluate(`(() => {
        const dialog = document.querySelector('dialog[open]');
        const heading = dialog.querySelector('.events h3').getBoundingClientRect();
        const actions = dialog.querySelector('footer .actions').getBoundingClientRect();
        return Math.abs(heading.left - actions.left) < 1 && Math.abs(heading.right - actions.right) < 1;
      })()`),
        `Resolve body aligns with both footer edges at ${width}px`,
      );
      await saveScreenshot(`resolve-${width}.png`);
    }
    await action("Add The Door to Destiny");
    await waitFor(`${primary}?.textContent.includes('Draw') && ${count} === ${before + 1}`);
    await activate("Undo");
    await waitFor(`${primary}?.textContent.includes('Resolve') && ${count} === ${before}`);
    await evaluate(primary + ".click()");
    await action("No ring used");
    await waitFor(`${primary}?.textContent.includes('Draw')`);
    assert(await evaluate(`${count} === ${before}`), "69A only adds Destiny when the Hours Ring is used");
    await evaluate("window.beforeReload = true");
    await send("Page.reload");
    await waitFor(`!window.beforeReload && ${primary}?.textContent.includes('Draw')`);
    await evaluate("window.originalRandom=Math.random;Math.random=()=>0;document.querySelector('.selection').click()");
    await waitFor("document.querySelector('.settings:enabled')");
    await evaluate("document.querySelector('.settings').click()");
    await waitFor("document.querySelector('input[id$=\"-pack4\"]')");
    // Insert every new card at the top. 86A is the last Beaten Path addition.
    await evaluate("document.querySelector('input[id$=\"-pack4\"]').click()");
    await activateMenuButton("Apply");
    await waitFor("document.body.innerText.includes('Deck settings saved.')");
    await activate("Back to menu");
    await activate("Close menu");
    await waitFor("!document.querySelector('dialog[open]')");
    await evaluate("document.querySelector('button.deck[data-track=path]').click()");
    await activate("Draw from The Beaten Path");
    await activate("Face-down card. Flip card");
    await waitFor("location.hash==='#/tracks/86A'");
    await waitFor(`${primary}?.textContent.includes('Resolve')`);
    await evaluate(primary + ".click()");
    await action("Record archived resources");
    await action("Save record");
    await waitFor(`!document.querySelector('dialog[open]') && ${primary}?.textContent.includes('Draw')`);
    await evaluate("Math.random=window.originalRandom");
    await activate("Draw from The Beaten Path");
    await activate("Face-down card. Flip card");
    await waitFor(`location.hash==='#/tracks/86B' && ${primary}?.textContent.includes('Resolve')`);
    await send("Page.reload");
    await waitFor(`!window.originalRandom && ${primary}?.textContent.includes('Resolve')`);
    await evaluate(primary + ".click()");
    await waitFor("document.querySelector('dialog[open]')?.innerText.includes('Recorded resources: Bone')");
    await action("Save record");
    await waitFor(`${primary}?.textContent.includes('Draw')`);
    await settle("dialog:has(.events)");
    await activate("Undo");
    await waitFor(`${primary}?.textContent.includes('Resolve')`);
    await evaluate(primary + ".click()");
    await waitFor("document.querySelector('dialog[open]')?.innerText.includes('Recorded resources: Bone')");
    assert(await evaluate("location.hash==='#/tracks/86B'"), "Undo restores the required record and source event after reload");
  },
);
