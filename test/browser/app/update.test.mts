import { runBrowser } from "../support/harness.mts";

await runBrowser(
  { name: "update", diagnostics: "document.querySelector('.brand')?.outerHTML" },
  async ({ base, send, viewport, waitFor, evaluate, activate, assert, saveScreenshot }) => {
    await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }] });
    await viewport(390, 844);
    await send("Page.addScriptToEvaluateOnNewDocument", {
      source: `{
        const check = Promise.withResolvers();
        const registration = Object.assign(new EventTarget(), {
          active: navigator.serviceWorker.controller,
          update: () => check.promise
        });
        Object.defineProperty(navigator.serviceWorker, 'ready', { value: Promise.resolve(registration) });
        window.finishBackgroundCheck = check.resolve;
      }`,
    });
    await send("Page.navigate", { url: new URL("/", base).href });
    await waitFor("document.documentElement?.hasAttribute('data-glass')");
    await activate("Open menu");
    await waitFor("document.querySelector('dialog[open] .brand')");
    await waitFor("document.querySelector('.brand').innerText.includes('Checking for updates')");
    assert(
      await evaluate(`(() => {
        const button = document.querySelector('.brand');
        return button.ariaDisabled === 'true' && button.getAnimations().length && button.querySelector('.row-icon').getAnimations().length;
      })()`),
      "Opening the menu during a background check shows both animations and disables repeat checks",
    );
    await evaluate("window.finishBackgroundCheck()");
    await waitFor("document.querySelector('.brand').innerText.includes('Check for updates')");
    for (const { width, available } of [
      { width: 390, available: false },
      { width: 1280, available: true },
    ]) {
      await viewport(width, 844);
      await saveScreenshot(`idle-${width}.png`);
      await evaluate(`(() => {
        const check = Promise.withResolvers();
        const registration = { active: navigator.serviceWorker.controller, update: () => check.promise };
        navigator.serviceWorker.getRegistration = async () => registration;
        window.finishCheck = available => {
          if (available) registration.waiting = { state: 'installed' };
          check.resolve();
          delete navigator.serviceWorker.getRegistration;
          delete window.finishCheck;
        };
        document.querySelector('.brand').click();
      })()`);
      await waitFor("document.querySelector('.brand').innerText.includes('Checking for updates')");
      const running = await evaluate<boolean>(`(() => {
        const button = document.querySelector('.brand');
        return [button, button.querySelector('.row-icon')].every(element => {
          const [animation] = element.getAnimations();
          if (!animation) return false;
          animation.currentTime = 3500;
          return animation.playState === 'running';
        });
      })()`);
      await saveScreenshot(`pending-${width}.png`);
      assert(running, `${width}: border and refresh icon keep animating during a slow check`);
      await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
      assert(
        await evaluate("!document.querySelector('.brand').getAnimations({ subtree: true }).length"),
        "Reduced motion suppresses both animations",
      );
      await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }] });
      const result = available ? "New version available" : "Guidepost is up to date";
      await evaluate(`window.finishCheck(${available})`);
      await waitFor(`document.querySelector('.brand').innerText.includes('${result}')`);
      await saveScreenshot(`complete-${width}.png`);
      assert(
        await evaluate("!document.querySelector('.brand').getAnimations({ subtree: true }).length"),
        `Update animations stop on '${result}'`,
      );
    }
  },
);
