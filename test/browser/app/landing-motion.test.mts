import { runBrowser } from "../support/harness.mts";

await runBrowser(
  { name: "landing-motion", diagnostics: "document.querySelector('.landing header')?.style.cssText" },
  async ({ base, send, evaluate, waitFor, assert, viewport, saveScreenshot, settle }) => {
    await viewport(390, 844);
    await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }] });
    await send("Page.navigate", { url: base.href });
    await waitFor("document.querySelector('.landing.is-ready .glow')");
    await settle(".landing header", false);
    await settle(".landing nav", false);
    await waitFor("document.querySelector('.glow .map')");
    assert(
      await evaluate(
        "document.querySelectorAll('.terrain path').length === 2 && [...document.querySelectorAll('.terrain path')].every(path => path.getTotalLength() > 0)",
      ),
      "Both contour layers have visible paths when the map appears",
    );

    const tilt = async (beta: number, gamma: number) => {
      await evaluate(`window.dispatchEvent(new DeviceOrientationEvent("deviceorientation", { beta: ${beta}, gamma: ${gamma} }))`);
      await settle(".landing header", false);
      return evaluate<number[]>(`[...document.querySelectorAll(".landing > header, .glow .lantern, .glow .map")].flatMap(element => {
          const { x, y } = element.getBoundingClientRect();
          return [x, y];
        })`);
    };

    const rest = await tilt(45, 0);
    const noise = await tilt(51, 5);
    assert(
      noise.every((value, i) => value === rest[i]),
      "Small sensor fluctuations leave the scene still",
    );
    const side = await tilt(45, 25);
    const [titleX, , ambientX, , mapX, mapY, lanternX] = side.map((value, i) => value - rest[i]);
    assert(titleX < -1 && ambientX > 1 && lanternX === ambientX, "Tilt moves both lantern layers opposite the title");
    assert(mapX === 0 && mapY === 0, "The map stays still during tilt");
    const before = await tilt(89, 80);
    const after = await tilt(91, -80);
    await saveScreenshot("portrait.png");
    await viewport(1280);
    await settle(".landing header", false);
    await saveScreenshot("wide.png");
    assert(
      after.every((value, i) => Math.abs(value - before[i]) < 0.5),
      "Crossing upright moves the title and glow by less than half a pixel",
    );
    const wideRest = await tilt(45, 0);
    await tilt(45, 25);
    await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
    await waitFor("matchMedia('(prefers-reduced-motion: reduce)').matches");
    const reduced = await tilt(45, -25);
    assert(
      reduced.every((value, i) => value === wideRest[i]),
      "Reduced motion restores the resting position and ignores further tilt",
    );
  },
);
