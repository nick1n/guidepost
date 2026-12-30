import { runBrowser } from "../support/harness.mts";

const nav = 'document.querySelector(".landing nav")';
const sceneIs = (state: "paused" | "running") =>
  `[".glow-source.flicker", ".lantern-glass", ".reveal", ".trail-light", ".journey .campfire"].every(selector =>
    document.querySelector(selector)?.getAnimations()[0]?.playState === "${state}")`;

await runBrowser(
  {
    name: "landing-swipe",
    diagnostics: `({ url: location.href, scrollY, tools: ${nav}?.getBoundingClientRect().toJSON(), inert: ${nav}?.inert, active: document.activeElement?.tagName })`,
  },
  async ({ base, send, viewport, waitFor, evaluate, frames, settle, saveScreenshot, assert, activate }) => {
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
