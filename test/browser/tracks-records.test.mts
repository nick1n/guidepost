import { runBrowser } from "./support/harness.mts";

await runBrowser(
  { name: "tracks-records", diagnostics: "JSON.stringify({url:location.href,text:document.body.innerText})" },
  async ({ base, send, reload, waitFor, activate, activateMenuButton, evaluate, assert, settle, saveScreenshot, viewport, key }) => {
    const primary = "document.querySelector('[data-tracks-primary]:enabled')";
    const reveal = async () => {
      const button = `document.querySelector('.drawn:not([inert]) button[aria-label="Face-down card. Flip card"]:enabled')`;
      await waitFor(button);
      await evaluate(button + ".click()");
    };
    const action = async (text: string) => {
      const button = `[...document.querySelectorAll("dialog[open] button:enabled")].find(b=>b.textContent.trim()===${JSON.stringify(text)})`;
      await waitFor(button);
      await evaluate(button + ".click()");
    };
    await send("Page.navigate", { url: new URL("/kdm/tracks/", base).href });
    await waitFor("document.querySelector('.settings:enabled')");
    await evaluate("document.querySelector('.settings').click()");
    await waitFor("document.querySelector('input[id$=\"-pack4\"]')");
    // With top insertion, Pack 3 puts 78A, 76A and 69A first on The Unknown Way.
    await evaluate("Math.random=()=>0;document.querySelector('input[id$=\"-pack3\"]').click()");
    const bravado = `document.querySelector('input[id$="-bravado-beta"]')`;
    await waitFor(`${bravado} && !${bravado}.matches(':disabled')`);
    await evaluate(`${bravado}.click()`);
    await activateMenuButton("Apply");
    await waitFor("document.body.innerText.includes('Deck settings saved.')");
    await activate("Back to menu");
    await activate("Close menu");
    await waitFor("!document.querySelector('dialog[open]')");
    await evaluate("document.querySelector('button.deck[data-track=unknown]').click()");
    for (const code of ["78A", "76A", "69A"]) {
      await activate("Draw from The Unknown Way");
      await waitFor(`location.hash==='#/${code}'`);
      await reveal();
      await settle(".stage");
      if (code !== "69A") {
        await waitFor(`${primary}?.textContent.includes('Resolve')`);
        if (code === "78A") {
          assert(
            await evaluate(`document.querySelector('.drawn:not([inert]) img.front')?.src.endsWith('/kdm/tracks/78A-beta.png')`),
            "Pack 3 and Bravado show the Crossbow on 78A while keeping Resolve available",
          );
          await key("ArrowLeft");
          await waitFor(`${primary}?.textContent.includes('Draw')`);
          continue;
        }
        await evaluate(primary + ".click()");
        if (code === "76A") {
          await action("Add 000 Dream Spectre to The Unknown Way");
          await activate("Draw from The Unknown Way");
          await reveal();
          await waitFor(`location.hash==='#/000' && ${primary}?.textContent.includes('Resolve')`);
          await evaluate(primary + ".click()");
          await waitFor("document.querySelector('dialog[open]')?.innerText.includes('Place in')");
          assert(
            !(await evaluate(`[...document.querySelectorAll('dialog[open] button')].some(b=>b.textContent.trim()==='No change')`)),
            "Dream Spectre requires a destination",
          );
          await action("1-4 Place in The Beaten Path");
          await waitFor(`${primary}?.textContent.includes('Draw')`);
          await activate("Undo");
          await waitFor(`location.hash==='#/000' && ${primary}?.textContent.includes('Resolve')`);
          await activate("Undo");
          await waitFor(`${primary}?.textContent.includes('Draw')`);
          assert(await evaluate("location.hash==='#/76A'"), "Undo skips the flip and reverses the Dream Spectre draw");
          await activate("Undo");
          await waitFor(`location.hash==='#/76A' && ${primary}?.textContent.includes('Resolve')`);
          await evaluate(primary + ".click()");
        }
        await action("No change");
        await waitFor(`${primary}?.textContent.includes('Draw')`);
      }
    }
    await waitFor(`${primary}?.textContent.includes('Resolve')`);
    await settle(".stage");
    await reload();
    await waitFor(`${primary}?.textContent.includes('Draw')`);
    await reveal();
    await waitFor(`${primary}?.textContent.includes('Resolve')`);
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
    await reload();
    await waitFor(`${primary}?.textContent.includes('Draw')`);
    await evaluate("Math.random=()=>0;document.querySelector('.selection').click()");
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
    await reveal();
    await waitFor("location.hash==='#/86A'");
    await waitFor(`${primary}?.textContent.includes('Resolve')`);
    await evaluate(primary + ".click()");
    await action("Record archived resources");
    await action("Save record");
    await waitFor(`!document.querySelector('dialog[open]') && ${primary}?.textContent.includes('Draw')`);
    await key("/", "Slash", 191);
    await waitFor("document.querySelector('dialog[open] [data-card-index-search]')");
    assert(
      !(await evaluate("document.querySelector('dialog[open]').innerText.includes('Recorded outcomes')")),
      "Cards only shows the index",
    );
    await evaluate("document.querySelector('dialog[open] input[value=recent]').click()");
    await waitFor(`document.querySelector('dialog[open] [aria-label="Recent draws"]')`);
    await settle("dialog[open]");
    for (const width of [375, 1024]) {
      await viewport(width, 760, width === 375);
      await settle("dialog[open]");
      await saveScreenshot(`hunt-log-${width}.png`);
    }
    assert(
      await evaluate(`document.querySelector('dialog[open] h3')?.textContent === 'Recorded outcomes'
        && document.querySelector('dialog[open] h3 + ul')?.innerText.includes('Bone')`),
      "The Hunt log shows the recorded resource above recent draws",
    );
    const remove = `document.querySelector('dialog[open] [aria-label="Remove recorded outcome for 86A"]')`;
    const point = await evaluate<{ x: number; y: number }>(`(() => {
      const { x, y, width, height } = ${remove}.getBoundingClientRect();
      return { x: x + width / 2, y: y + height / 2 };
    })()`);
    const press = () => send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point] });
    const release = () => send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await press();
    await release();
    await waitFor("document.querySelector('dialog[open]').innerText.includes('Hold to remove')");
    assert(await evaluate(`${remove}?.closest('li').innerText.includes('Bone')`), "A tap leaves the recorded outcome intact");
    await press();
    await waitFor("!document.querySelector('dialog[open]').innerText.includes('Recorded outcomes')");
    await release();
    assert(
      await evaluate(`document.querySelector('dialog[open] [aria-label="Recent draws"]')?.innerText.includes('86A')`),
      "Removing the last outcome keeps its draw in the Hunt log",
    );
    await key("Escape");
    await waitFor("!document.querySelector('dialog[open]')");
    await reload();
    await waitFor(`${primary}?.textContent.includes('Draw')`);
    await activate("Undo");
    await waitFor(`location.hash==='#/86A' && ${primary}?.textContent.includes('Draw')`);
    await activate("Draw from The Beaten Path");
    await reveal();
    await waitFor(`location.hash==='#/86B' && ${primary}?.textContent.includes('Resolve')`);
    await reload();
    await waitFor(`${primary}?.textContent.includes('Draw')`);
    await reveal();
    await waitFor(`${primary}?.textContent.includes('Resolve')`);
    await evaluate(primary + ".click()");
    await waitFor("document.querySelector('dialog[open]')?.innerText.includes('Recorded resources: Bone')");
    await action("Save record");
    await waitFor(`${primary}?.textContent.includes('Draw')`);
    await settle("dialog:has(.events)");
    await activate("Undo");
    await waitFor(`${primary}?.textContent.includes('Resolve')`);
    await evaluate(primary + ".click()");
    await waitFor("document.querySelector('dialog[open]')?.innerText.includes('Recorded resources: Bone')");
    assert(await evaluate("location.hash==='#/86B'"), "Undo restores the required record and source event after reload");
  },
);
