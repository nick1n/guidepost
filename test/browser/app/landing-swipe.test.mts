import { runBrowser } from "../support/harness.mts";

const nav = 'document.querySelector(".landing nav")';
const showTools = `document.querySelector('button[aria-label="Show Guidepost tools"]')`;
const sceneIs = (state: "paused" | "running") =>
  `[".glow-source.flicker", ".lantern-glass", ".reveal", ".trail-light", ".journey .campfire"].every(selector =>
    document.querySelector(selector)?.getAnimations()[0]?.playState === "${state}")`;

await runBrowser(
  {
    name: "landing-swipe",
    diagnostics: `({ url: location.href, scrollY, tools: ${nav}?.getBoundingClientRect().toJSON(), inert: ${nav}?.inert, active: document.activeElement?.tagName })`,
  },
  async ({ base, send, viewport, waitFor, evaluate, frames, settle, saveScreenshot, assert, activate, key }) => {
    const swipe = async (input: "touch" | "mouse", x: number, y: number, dx: number, dy = 0) => {
      const start = await evaluate<number>(`${nav}.getBoundingClientRect().left`);
      if (input === "touch") await send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
      else await send("Input.dispatchMouseEvent", { type: "mousePressed", x, y, button: "left", clickCount: 1 });
      for (const part of [0.25, 0.5, 1]) {
        const point = { x: x + dx * part, y: y + dy * part };
        if (input === "touch") await send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [point] });
        else await send("Input.dispatchMouseEvent", { type: "mouseMoved", ...point, button: "left", buttons: 1 });
        await frames();
      }
      const movement = (await evaluate<number>(`${nav}.getBoundingClientRect().left`)) - start;
      if (movement && (await evaluate('matchMedia("(prefers-reduced-motion: no-preference)").matches'))) {
        assert(await evaluate(sceneIs("paused")), "The lantern and trail pause while the tools follow the drag");
      }
      if (input === "touch") await send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      else await send("Input.dispatchMouseEvent", { type: "mouseReleased", x: x + dx, y: y + dy, button: "left", clickCount: 1 });
      return movement;
    };
    const checkTools = async (hidden: boolean) => {
      await settle(".landing nav", false);
      assert(
        await evaluate(`(() => {
          const tools = ${nav};
          const bounds = tools.getBoundingClientRect();
          const root = document.documentElement;
          return root.scrollWidth === root.clientWidth && tools.inert === ${hidden} &&
            (${hidden} ? bounds.left >= root.clientWidth - 1 : Math.abs(bounds.right - root.clientWidth) < 1);
        })()`),
        `The tools are ${hidden ? "offscreen and inert" : "visible and interactive"} without horizontal overflow`,
      );
      if (!hidden) assert(await evaluate(`!${showTools}`), "The expand button disappears when the tools are visible");
    };

    await viewport(1280, 1400);
    await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }] });
    await send("Page.navigate", { url: base.href });
    await waitFor('document.querySelector(".landing .map")');
    for (const input of ["mouse", "touch"] as const) {
      if (input === "touch") {
        await viewport(390, 844);
        await send("Emulation.setTouchEmulationEnabled", { enabled: true });
        await frames();
      }
      const { x, y } = await evaluate<{ x: number; y: number }>(`(() => {
        const link = ${nav}.querySelector("a").getBoundingClientRect();
        return { x: link.left + 50, y: link.top + link.height / 2 };
      })()`);
      const blocked = await swipe(input, x, y, -70);
      assert(blocked === 0, "Dragging an open panel farther left keeps it in place");
      await swipe(input, x, y, 30);
      await checkTools(false);
      const movement = await swipe(input, x, y, 120);
      assert(Math.abs(movement - 120) < 1, `The tools follow a ${input} drag from a link without opening it`);
      await frames();
      assert(
        await evaluate(`${nav}.getAnimations().some(animation => animation.transitionProperty === "transform")`),
        "Releasing the drag slides the tools the rest of the way",
      );
      assert(await evaluate(sceneIs("paused")), "The background stays paused during the slide");
      await checkTools(true);
      await waitFor(sceneIs("running"));
      assert(
        await evaluate(`(() => {
          ${nav}.querySelector("a").focus();
          return !${nav}.contains(document.activeElement) && !!document.querySelector(".glow .map");
        })()`),
        "Hidden links cannot take focus and the map stays mounted",
      );
      await saveScreenshot(`${input}-map.png`);
      // Start below the list on tall screens and over the lantern on phones.
      const back = input === "mouse" ? await swipe(input, 860, 1260, -110) : await swipe(input, 200, 680, -110);
      assert(Math.abs(back + 110) < 1, `A leftward ${input} drag pulls the tools back from the map`);
      await checkTools(false);
      assert(await evaluate('!document.querySelector(".landing.is-relighting")'), "Swiping leaves the lantern lit");
      await saveScreenshot(`${input}-tools.png`);

      await swipe(input, x, y, 120);
      await checkTools(true);
      await waitFor(sceneIs("running"));
      const center = await evaluate<{ x: number; y: number }>(`(() => {
        const drawer = document.querySelector("[data-menu-trigger]").getBoundingClientRect();
        return { x: drawer.left + drawer.width / 2, y: innerHeight / 2 };
      })()`);
      assert(
        await evaluate(`(() => {
          const button = ${showTools}?.getBoundingClientRect();
          return button && Math.abs(button.left + button.width / 2 - ${center.x}) < 1 &&
            Math.abs(button.top + button.height / 2 - ${center.y}) < 1;
        })()`),
        "The expand button sits halfway up the screen in line with the drawer button",
      );
      if (input === "touch") {
        await send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [center] });
        await send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
        await frames();
      } else {
        await evaluate(`${showTools}.focus()`);
        await key("Enter");
        assert(await evaluate(`document.activeElement === ${nav}.querySelector("a")`), "Keyboard expansion focuses the first tool");
      }
      assert(await evaluate(sceneIs("paused")), "Expanding with the button pauses the background during the slide");
      await checkTools(false);
      await waitFor(sceneIs("running"));
    }

    // Open the drawer before a short drag has finished snapping back.
    await swipe("touch", 120, 400, 30);
    await activate("Open menu");
    await waitFor('document.querySelector("dialog[data-swipe-ignore]").open');
    const trailTime = 'document.querySelector(".reveal").getAnimations()[0].currentTime';
    const pausedAt = await evaluate<number>(trailTime);
    await checkTools(false);
    assert(await evaluate(sceneIs("paused")), "The tools finishing their slide cannot restart motion behind an open drawer");
    await activate("Close menu");
    await waitFor('!document.querySelector("dialog[data-swipe-ignore]").open');
    assert((await evaluate(trailTime)) === pausedAt, "The trail holds its position through drawer dismissal");
    await waitFor(sceneIs("running"));
    await waitFor(`${trailTime} > ${pausedAt}`);

    await swipe("touch", 160, 550, 10, -135);
    await waitFor("scrollY > 0");
    await checkTools(false);
    await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
    await swipe("touch", 120, 400, 100);
    assert(await evaluate(`${nav}.getAnimations().length === 0`), "Reduced motion skips the slide");
    await checkTools(true);
    await swipe("touch", 260, 400, -100);
    await checkTools(false);
  },
);
