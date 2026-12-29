import { runBrowser } from "../support/harness.mts";

await runBrowser(
  {
    name: "landing-motion",
    diagnostics: `({
      heading: document.querySelector(".landing header")?.style.cssText,
      drawing: document.querySelectorAll(".map mask").length,
      lights: document.querySelectorAll(".trail-light").length,
      finished: document.querySelectorAll(".finished .marker").length,
      animations: document.querySelector(".finished")?.getAnimations().map(animation => animation.animationName),
    })`,
  },
  async ({ base, send, evaluate, waitFor, assert, viewport, saveScreenshot, settle, activate, frames }) => {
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

    const checkDurations = async (...seconds: number[]) => {
      const durations = await evaluate<number[][]>(`[".reveal", ".trail-light", ".trail-light svg"].map(selector =>
        [...document.querySelectorAll(selector)].map(element => element.getAnimations()[0].effect.getTiming().duration / 1000))`);
      assert(
        durations.every((times) => times.length === seconds.length && times.every((time, i) => time === seconds[i])),
        `The trail, light, and contours share the expected durations in seconds (${seconds.join(", ")})`,
      );
    };
    const checkLight = async (phase: number, resting = false) => {
      assert(
        await evaluate(`(() => {
          const path = document.querySelector(".reveal");
          const light = document.querySelector(".trail-light");
          const contours = light.querySelector("svg");
          const terrain = document.querySelector(".terrain");
          const duration = path.getAnimations()[0].effect.getTiming().duration;
          const time = duration * ${phase};
          for (const element of [path, light, contours]) {
            const animation = element.getAnimations()[0];
            animation.pause();
            animation.currentTime = time;
          }
          const map = terrain.getScreenCTM();
          const progress = parseFloat(getComputedStyle(light).offsetDistance) / 100;
          const drawn = 1 - parseFloat(getComputedStyle(path).strokeDashoffset);
          const tip = path.getPointAtLength(path.getTotalLength() * progress).matrixTransform(map);
          const rect = light.getBoundingClientRect();
          const lit = contours.getScreenCTM();
          const marker = document.querySelector(".drawing .marker");
          const stop = marker.getBoundingClientRect();
          if (${resting}) {
            if (progress !== 0.5 || drawn !== 0.5) return false;
            if (Math.hypot(stop.x + stop.width / 2 - tip.x, stop.y + stop.height / 2 - tip.y) >= 1) return false;
          } else if (${phase} < 0.5 ? progress >= 0.5 : progress <= 0.5) return false;
          return marker.parentElement.getAttribute("mask") === "url(#" + path.parentElement.id + ")" &&
            Math.abs(progress - drawn) <= 1000 / (duration * 15) + 0.00001 &&
            Math.hypot(rect.x + rect.width / 2 - tip.x, rect.y + rect.height / 2 - tip.y) < 1 &&
            Math.hypot(lit.e - map.e, lit.f - map.f) < 1 && Math.abs(lit.a - map.a) < 0.001 &&
            [...terrain.querySelectorAll("path")].every(path => contours.querySelector('use[href="#' + path.id + '"]'));
        })()`),
        resting
          ? "The light and trail rest at the midpoint marker with the contours still aligned"
          : "The light follows the moving trail tip while the illuminated contours stay aligned with the map",
      );
    };
    await checkDurations(24);
    await checkLight(0.4);
    await checkLight(0.46, true);
    await checkLight(0.54, true);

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
    await checkDurations(48);
    assert(
      await evaluate(`parseFloat(getComputedStyle(document.querySelector(".reveal")).strokeDashoffset) === 0.5 &&
        [...document.querySelectorAll(".trail-light, .trail-light svg")].every(element =>
          getComputedStyle(element).offsetDistance === "50%")`),
      "Rotating the viewport keeps the opening trail and its light halfway along the route",
    );
    await checkLight(0.65);
    await saveScreenshot("wide.png");
    assert(
      after.every((value, i) => Math.abs(value - before[i]) < 0.5),
      "Crossing upright moves the title and glow by less than half a pixel",
    );
    assert(
      await evaluate(`(() => {
        const glass = getComputedStyle(document.querySelector(".lantern-glass"));
        const glow = getComputedStyle(document.querySelector(".glow-source.flicker"));
        return glass.animationName !== "none" && glass.animationDuration === glow.animationDuration &&
          glass.animationDelay === glow.animationDelay && glass.opacity === glow.opacity;
      })()`),
      "The lantern glass and nearby glow flicker together",
    );

    const finishAnimations = async (selector: string, nextRoll?: number) => {
      await evaluate(`(async () => {
        const roll = ${nextRoll};
        const random = Math.random;
        try {
          if (roll !== undefined) Math.random = () => roll;
          for (const element of document.querySelectorAll("${selector}")) element.getAnimations()[0].finish();
          // The animationend handler picks the next route before the next paint.
          if (roll !== undefined) await new Promise(requestAnimationFrame);
        } finally {
          Math.random = random;
        }
      })()`);
      await frames();
    };
    const lantern = "Extinguish the guidepost lantern";
    const finishRelight = async () => {
      await finishAnimations(".guidepost image");
      assert(
        await evaluate("!!document.querySelector('.landing.is-brighter .guidepost[aria-disabled=false]')"),
        "Finishing the relight brightens the lantern and enables it again",
      );
    };
    await activate(lantern);
    const layers = await evaluate<number[][]>(`(() => {
      const randomized = CSS.supports("animation-duration", "random(element-scoped, 4s, 6s)");
      const phases = randomized ? [0.5, 0.54, 0.57, 1] : [0.5, 0.58, 0.62, 1];
      return [...document.querySelectorAll(".light-output")].map(element => {
        const animation = element.getAnimations()[0];
        const { duration } = animation.effect.getTiming();
        animation.pause();
        return phases.map(phase => {
          animation.currentTime = duration * phase;
          return Number(getComputedStyle(element).opacity);
        });
      });
    })()`);
    const [glow] = layers;
    assert(
      layers.length === 3 && layers.every((layer) => layer.every((opacity, i) => opacity === glow[i])),
      "The glass and both fields of light relight in sync",
    );
    const [dark, spark, dip, lit] = glow;
    assert(dark === 0 && spark > dip && dip > 0 && lit === 1, "The extinguished flame falters before returning to full light");
    await finishRelight();

    const opening = await evaluate<string>('document.querySelector(".reveal").getAttribute("d")');
    // Draw a vertical trail next, then a horizontal one so both directions are on screen during rotation.
    await finishAnimations(".reveal", 0.05);
    assert(
      (await evaluate('document.querySelector(".finished path")?.getAttribute("d")')) === opening &&
        (await evaluate(`!document.querySelector(".finished mask, .finished [mask]") &&
          document.querySelectorAll(".trail-light").length === 1 && document.querySelectorAll(".map .marker").length === 2`)),
      "The completed trail moves to the unmasked layer and only the next trail has a light",
    );
    await finishAnimations(".finished", 0.75);
    assert(
      await evaluate(`!document.querySelector(".finished") && document.querySelectorAll(".trail-light").length === 2 &&
        document.querySelectorAll(".map .marker").length === 2`),
      "The old trail fades away before its replacement joins the drawing trail",
    );
    await checkDurations(20, 40);
    await viewport(390, 844);
    await frames();
    await checkDurations(40, 20);
    await finishAnimations("mask:last-of-type .reveal");
    await finishAnimations(".reveal");
    assert(
      await evaluate(`document.querySelectorAll(".finished .marker").length === 2 &&
        !document.querySelector(".trail-light, .map mask")`),
      "Both trails can finish out of order and stay visible until their own fades end",
    );
    await finishAnimations(".finished");
    assert(
      await evaluate('document.querySelectorAll(".trail-light").length === 2 && document.querySelectorAll(".map .marker").length === 2'),
      "Each finished trail frees exactly one spot for its replacement",
    );

    await viewport(1280);
    await settle(".landing header", false);
    const wideRest = await tilt(45, 0);
    await tilt(45, 25);
    await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
    await waitFor("matchMedia('(prefers-reduced-motion: reduce)').matches");
    await waitFor('document.querySelector(".finished")');
    const reduced = await tilt(45, -25);
    assert(
      reduced.every((value, i) => value === wideRest[i]),
      "Reduced motion restores the resting position and ignores further tilt",
    );
    assert(
      await evaluate(`[...document.querySelectorAll(".glow-source, .lantern-glass, .lantern-core")]
        .every(element => !element.getAnimations().length)`),
      "Reduced motion stops the lantern flicker and pulse",
    );
    assert(
      await evaluate(`document.querySelectorAll(".finished .marker").length === 2 &&
        !document.querySelector(".trail-light, .map mask") && !document.querySelector(".finished").getAnimations().length`),
      "Reduced motion shows two stationary trails without lights or animated masks",
    );
    await activate(lantern);
    await finishRelight();
  },
);
