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

    const tilt = (beta: number, gamma: number) =>
      evaluate<number[]>(`new Promise(resolve => {
        window.dispatchEvent(new DeviceOrientationEvent("deviceorientation", { beta: ${beta}, gamma: ${gamma} }));
        requestAnimationFrame(() => resolve(["header", ".glow"].flatMap(selector => {
          const { style } = document.querySelector(".landing " + selector);
          return ["x", "y"].map(axis => parseFloat(style.getPropertyValue("--lighting-" + axis)));
        })));
      })`);

    const side = await tilt(45, 25);
    const before = await tilt(89, 80);
    const after = await tilt(91, -80);
    await saveScreenshot("portrait.png");
    await viewport(1280);
    await settle(".landing header", false);
    await saveScreenshot("wide.png");
    assert(side[0] > 1 && side[2] > 1, "Sideways tilt moves the title and glow");
    assert(
      after.every((value, i) => Math.abs(value - before[i]) < 0.5),
      "Crossing upright moves the title and glow by less than half a pixel",
    );
    await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
    await waitFor("matchMedia('(prefers-reduced-motion: reduce)').matches");
    const reduced = await tilt(45, -25);
    assert(
      reduced.every((value, i) => value === after[i]),
      "Reduced motion ignores further tilt",
    );
  },
);
