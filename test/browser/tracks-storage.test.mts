import { runBrowser } from "./support/harness.mts";

await runBrowser(
  { name: "tracks-storage", diagnostics: "JSON.stringify({url:location.href,text:document.body.innerText})" },
  async ({ base, send, evaluate, waitFor, activate, assert, viewport, saveScreenshot }) => {
    const deck = "document.querySelector('button.deck[data-track=path]')";
    const heading = "document.querySelector('main.tracks h1')";
    const notice = "document.querySelector('main.tracks .notice[role=alert]')";
    const defaultName = "Unnamed Settlement 1";
    const reloadMessage = "Database changed. Reload this page.";

    const expectSettlement = (name: string) =>
      waitFor(`${deck} && !${deck}.disabled && ${heading}.textContent.includes(${JSON.stringify(name)})`);
    const expectReload = () => waitFor(`${notice}?.textContent.includes(${JSON.stringify(reloadMessage)})`);
    const deleteDatabase = () =>
      evaluate(`new Promise((resolve, reject) => {
        const request = indexedDB.deleteDatabase('guidepost');
        request.onsuccess = () => resolve(true);
        request.onerror = () => reject(request.error);
      })`);
    const rename = async (previous: string, next: string) => {
      await activate(`Edit settlement name, ${previous}`);
      await send("Input.insertText", { text: next });
      await evaluate("document.querySelector('.settlement-form').requestSubmit()");
    };

    await viewport(375, 740, true);
    await send("Page.navigate", { url: new URL("/", base).href });
    await waitFor(`(async () => {
      if (!(await indexedDB.databases()).some(database => database.name === 'guidepost')) return false;
      return new Promise((resolve, reject) => {
        const open = indexedDB.open('guidepost');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const read = open.result.transaction('preferences').objectStore('preferences').get('guidepost:database-id');
          read.onsuccess = () => resolve(typeof read.result === 'string');
          read.onerror = () => reject(read.error);
          open.result.close();
        };
      });
    })()`);
    await deleteDatabase();
    await evaluate("window.beforeNavigation = true; document.querySelector('a[href*=\"/kdm/tracks\"]').click()");
    await expectReload();
    assert(
      await evaluate(`window.beforeNavigation && ${deck}.disabled && !${notice}.querySelector('button')`),
      "A settlement load after invalidation requires reload and keeps the decks disabled",
    );
    const headingVisible = `${heading}.getBoundingClientRect().bottom <= ${notice}.getBoundingClientRect().top`;
    assert(await evaluate(headingVisible), "The reload notice leaves the settlement heading visible on a narrow screen");
    await saveScreenshot("reload-after-load.png");

    await send("Page.reload");
    await expectSettlement(defaultName);
    await rename(defaultName, "Lantern");
    await expectSettlement("Lantern");
    await rename("Lantern", "Ashfall");
    await expectSettlement("Ashfall");
    await viewport(1280, 900, false);
    await deleteDatabase();
    await rename("Ashfall", "New name");
    await expectReload();
    assert(
      await evaluate(`${deck}.disabled && ${heading}.textContent.includes('Ashfall') && !${notice}.querySelector('button')`),
      "A save after invalidation preserves the last confirmed settlement and requires reload",
    );
    assert(await evaluate(headingVisible), "The reload notice leaves the settlement heading visible on a wide screen");
    await saveScreenshot("reload-after-save.png");
  },
);
