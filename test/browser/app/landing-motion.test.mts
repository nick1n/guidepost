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
  async ({ base, send, evaluate, waitFor, assert, viewport, saveScreenshot, settle, activate, frames, reload }) => {
    await viewport(390, 844);
    // Exercise all lantern layers and both trail slots regardless of the host's rendering speed.
    await send("Page.addScriptToEvaluateOnNewDocument", { source: 'sessionStorage.setItem("guidepost:effects", "full")' });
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
      const durations = await evaluate<number[][]>(`[".reveal", ".trail-light", ".trail-light svg", ".journey .campfire"].map(selector =>
        [...document.querySelectorAll(selector)].map(element => element.getAnimations()[0].effect.getTiming().duration / 1000))`);
      assert(
        durations.every((times) => times.length === seconds.length && times.every((time, i) => time === seconds[i])),
        `The trail, light, contours, and campfire share the expected durations in seconds (${seconds.join(", ")})`,
      );
    };
    const checkLight = async (fromCamp: number, resting = false, index = 0) => {
      assert(
        await evaluate(`(() => {
          const path = document.querySelectorAll(".reveal")[${index}];
          const camp = document.querySelectorAll(".journey .campfire")[${index}];
          const light = camp.parentElement.querySelector(".trail-light");
          const contours = light.querySelector("svg");
          const terrain = document.querySelector(".terrain");
          const { duration, delay } = camp.getAnimations()[0].effect.getTiming();
          const time = duration * (0.5 + ${fromCamp}) + delay;
          for (const animation of [path.getAnimations()[0], ...light.parentElement.getAnimations({ subtree: true })]) {
            animation.pause();
            animation.currentTime = time;
          }
          const map = terrain.getScreenCTM();
          const progress = parseFloat(getComputedStyle(light).offsetDistance) / 100;
          const drawn = 1 - parseFloat(getComputedStyle(path).strokeDashoffset);
          const tip = path.getPointAtLength(path.getTotalLength() * progress).matrixTransform(map);
          const rect = light.getBoundingClientRect();
          const lit = contours.getScreenCTM();
          const marker = document.querySelectorAll(".drawing .marker")[${index}];
          const distance = parseFloat(getComputedStyle(marker).offsetDistance) / 100;
          if (distance < 0.3 || distance > 0.7) return false;
          const stop = marker.getBoundingClientRect();
          const fire = camp.getBoundingClientRect();
          if (Math.hypot(fire.x + fire.width / 2 - stop.x - stop.width / 2, fire.y + fire.height / 2 - stop.y - stop.height / 2) >= 1) return false;
          if (${resting}) {
            if (Math.abs(progress - distance) > 0.00001 || Math.abs(drawn - distance) > 0.00001) return false;
            if (Math.hypot(stop.x + stop.width / 2 - tip.x, stop.y + stop.height / 2 - tip.y) >= 1) return false;
          } else if (${fromCamp} < 0 ? progress >= distance : progress <= distance) return false;
          // The mask can trail the continuously moving light by up to one 15 Hz tick.
          return marker.parentElement.getAttribute("mask") === "url(#" + path.parentElement.id + ")" &&
            drawn <= progress + 0.00001 && progress - drawn <= 1.25 * 1000 / (duration * 15) + 0.00001 &&
            Math.hypot(rect.x + rect.width / 2 - tip.x, rect.y + rect.height / 2 - tip.y) < 1 &&
            Math.hypot(lit.e - map.e, lit.f - map.f) < 1 && Math.abs(lit.a - map.a) < 0.001 &&
            [...terrain.querySelectorAll("path")].every(path => contours.querySelector('use[href="#' + path.id + '"]'));
        })()`),
        resting
          ? "The light and trail rest at the camp marker with the contours still aligned"
          : "The light follows the moving trail tip while the illuminated contours stay aligned with the map",
      );
      return evaluate<number>(`Number(getComputedStyle(document.querySelectorAll(".journey .campfire")[${index}]).opacity)`);
    };
    const stops = () =>
      evaluate<number[]>(
        '[...document.querySelectorAll(".drawing .marker")].map(marker => parseFloat(getComputedStyle(marker).offsetDistance) / 100)',
      );
    const checkRotatedStop = async (index: number, distance: number, opacity: number) => {
      assert(
        await evaluate(`(() => {
          const reveal = document.querySelectorAll(".reveal")[${index}];
          const marker = document.querySelectorAll(".drawing .marker")[${index}];
          const journey = document.querySelectorAll(".journey")[${index}];
          const drawn = 1 - parseFloat(getComputedStyle(reveal).strokeDashoffset);
          const fire = Number(getComputedStyle(journey.querySelector(".campfire")).opacity);
          return Math.abs(drawn - ${distance}) < 0.00001 && Math.abs(fire - ${opacity}) < 0.001 &&
            [marker, ...journey.querySelectorAll(".trail-light, svg, .campfire")].every(element =>
              Math.abs(parseFloat(getComputedStyle(element).offsetDistance) / 100 - ${distance}) < 0.00001);
        })()`),
        "Rotating the viewport keeps the trail, light and campfire at the same stop",
      );
    };
    const checkCadence = async () => {
      assert(
        await evaluate(`[...document.querySelectorAll(".reveal, .trail-light, .trail-light svg, .companion")].every(element => {
          const reveal = element.matches(".reveal");
          const animation = element.getAnimations()[0];
          animation.pause();
          const positions = new Set();
          // Sample between display frames too, so a fixed 60 Hz cap would also fail.
          const samples = 120;
          for (let frame = 0; frame < samples; frame++) {
            animation.currentTime = 2000 + (frame + 0.5) * 1000 / samples;
            const style = getComputedStyle(element);
            positions.add(reveal ? style.strokeDashoffset : style.offsetDistance);
          }
          return positions.size === (reveal ? 15 : samples);
        })`),
        "The browser interpolates lights, lit contours and companions continuously while trails reveal at 15 Hz",
      );
    };
    const openingSeconds = 60;
    await checkDurations(openingSeconds);
    await checkCadence();
    const [openingStop] = await stops();
    const unlit = await checkLight(-0.1);
    await checkLight(-0.035, true);
    const fire = await checkLight(0.035, true);

    const tilt = async (beta: number, gamma: number) => {
      // Allow a full sample interval even for noise that causes no visible transition.
      await evaluate(`new Promise(done => {
        window.dispatchEvent(new DeviceOrientationEvent("deviceorientation", { beta: ${beta}, gamma: ${gamma} }));
        setTimeout(done, 50);
      })`);
      await settle(".landing header", false);
      return evaluate<number[]>(`[...document.querySelectorAll(".landing > header, .glow .lantern, .glow .map")].flatMap(element => {
          const { x, y } = element.getBoundingClientRect();
          return [x, y];
        })`);
    };

    const checkGlowBounds = async () => {
      assert(
        await evaluate(`(() => {
          const glow = document.querySelector(".glow");
          const lights = glow.getAnimations({ subtree: true })
            .filter(({ effect }) => effect.getTiming().iterations === Infinity)
            .map(({ effect }) => effect.target);
          return lights.includes(glow.querySelector(".pulse")) &&
            [...lights, ...glow.querySelectorAll(".light-field")].every(element => {
              const { width, height } = element.getBoundingClientRect();
              return width < innerWidth && height < innerHeight;
            });
        })()`),
        "The lantern keeps pulsing while its animated lights and their filters stay smaller than the viewport",
      );
    };
    await checkGlowBounds();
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
    await checkGlowBounds();
    await checkDurations(openingSeconds);
    await checkRotatedStop(0, openingStop, fire);
    const ember = await checkLight(0.15);
    assert(unlit === 0 && fire > ember && ember > 0, "The campfire kindles during the stop and leaves an ember at the marker");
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
      layers.length === 4 && layers.every((layer) => layer.every((opacity, i) => opacity === glow[i])),
      "The glass, ambient light, pulse and flicker relight in sync",
    );
    const [dark, spark, dip, lit] = glow;
    assert(dark === 0 && spark > dip && dip > 0 && lit === 1, "The extinguished flame falters before returning to full light");
    await finishRelight();

    const opening = await evaluate<string>('document.querySelector(".reveal").getAttribute("d")');
    // Send a pair north, then a single light east so both directions are on screen during rotation.
    await finishAnimations(".reveal", 0.001);
    assert(
      (await evaluate('document.querySelector(".finished path")?.getAttribute("d")')) === opening &&
        (await evaluate(`!document.querySelector(".finished mask, .finished [mask]") &&
          document.querySelectorAll(".trail-light").length === 1 && document.querySelectorAll(".map .marker").length === 2`)),
      "The completed trail moves to the unmasked layer and only the next trail has a light",
    );
    assert(
      await evaluate(`(() => {
        const trail = document.querySelector(".finished");
        const camp = document.querySelector(".campfire.fading");
        const { delay, duration } = trail.getAnimations()[0].effect.getTiming();
        if ([camp, trail.querySelector(".marker")].some(element =>
          Math.abs(parseFloat(getComputedStyle(element).offsetDistance) / 100 - ${openingStop}) > 0.00001)) return false;
        if (Number(getComputedStyle(camp).opacity) !== ${ember}) return false;
        for (const node of [trail, camp]) {
          const animation = node.getAnimations()[0];
          animation.pause();
          animation.currentTime = delay + duration / 2;
        }
        return Math.abs(Number(getComputedStyle(camp).opacity) - ${ember} / 2) < 0.01;
      })()`),
      "The ember keeps its brightness across the handoff and fades with the finished trail",
    );
    await finishAnimations(".finished", 0.999);
    assert(
      await evaluate(`!document.querySelector(".finished, .campfire.fading") && document.querySelectorAll(".trail-light").length === 2 &&
        document.querySelectorAll(".map .marker").length === 2`),
      "The old trail fades away before its replacement joins the drawing trail",
    );
    await checkDurations(20, 40);
    await checkCadence();
    const [early, late] = await stops();
    assert(early < 0.31 && late > 0.69, "Simultaneous trails can stop near opposite ends of the 30% to 70% range");
    const lateFire = await checkLight(0, true, 1);
    await checkLight(0, true);
    await checkLight(-0.15);
    const checkCompanion = async () => {
      assert(
        await evaluate(`(() => {
          const light = document.querySelector(".trail-light");
          const follower = document.querySelector(".companion");
          const path = document.querySelector(".reveal");
          const distance = path.getTotalLength() * parseFloat(getComputedStyle(light).offsetDistance) / 100;
          const behind = path.getPointAtLength(distance - 14).matrixTransform(document.querySelector(".terrain").getScreenCTM());
          const rect = follower.getBoundingClientRect();
          return Math.hypot(rect.x + rect.width / 2 - behind.x, rect.y + rect.height / 2 - behind.y) < 2 &&
            document.querySelectorAll(".lights svg").length === 2;
        })()`),
        "A companion follows the same path without duplicating the illuminated contours",
      );
    };
    await checkCompanion();
    await viewport(390, 844);
    await frames();
    await checkDurations(40, 40);
    await checkRotatedStop(1, late, lateFire);
    await checkCompanion();
    await finishAnimations("mask:last-of-type .reveal");
    await finishAnimations(".reveal");
    assert(
      await evaluate(`document.querySelectorAll(".finished .marker").length === 2 &&
        !document.querySelector(".trail-light, .map mask")`),
      "Both trails can finish out of order and stay visible until their own fades end",
    );
    await finishAnimations(".finished:last-of-type", 0.32);
    await finishAnimations(".finished", 0.38);
    assert(
      await evaluate('document.querySelectorAll(".trail-light").length === 2 && document.querySelectorAll(".map .marker").length === 2'),
      "Each finished trail frees exactly one spot for its replacement",
    );
    assert(
      await evaluate(`(() => {
        const blue = document.querySelector(".trail-light.blue");
        const warm = document.querySelector(".trail-light.falter");
        return getComputedStyle(blue).backgroundImage !== getComputedStyle(warm).backgroundImage &&
          getComputedStyle(blue.querySelector("svg")).stroke !== getComputedStyle(warm.querySelector("svg")).stroke;
      })()`),
      "The blue light also changes the color of its nearby contours",
    );
    assert(
      await evaluate(`(() => {
        const light = document.querySelector(".trail-light.falter");
        const camp = light.parentElement.querySelector(".campfire");
        const { delay, duration } = camp.getAnimations()[0].effect.getTiming();
        const stop = parseFloat(getComputedStyle(camp).offsetDistance);
        const sample = phase => {
          for (const animation of light.getAnimations()) {
            animation.pause();
            animation.currentTime = phase * duration + delay;
          }
          const style = getComputedStyle(light);
          return { opacity: Number(style.opacity), atCamp: Math.abs(parseFloat(style.offsetDistance) - stop) < 0.001 };
        };
        const before = sample(0.4);
        const dip = sample(0.475);
        const after = sample(0.53);
        return before.opacity === 1 && dip.opacity < 0.3 && after.opacity === 1 &&
          dip.atCamp && after.atCamp;
      })()`),
      "A faltering lantern dips and recovers while paused at its camp",
    );
    await finishAnimations(".reveal");
    await finishAnimations(".finished:last-of-type", 0.35);
    await finishAnimations(".finished", 0.75);
    await checkDurations(40, 40);
    await checkLight(0, true);

    await viewport(1280);
    await settle(".landing header", false);
    await checkDurations(40, 40);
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
        !document.querySelector(".lights, .map mask") && !document.querySelector(".finished").getAnimations().length`),
      "Reduced motion shows two stationary trails without lights or animated masks",
    );
    await activate(lantern);
    await finishRelight();

    await evaluate('location.hash = "#/encounters"');
    await frames();
    assert(
      await evaluate('!document.querySelector(".lights") && document.querySelectorAll(".finished .marker").length === 2'),
      "The encounter preview respects reduced motion",
    );
    await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }] });
    await reload();
    await waitFor('document.querySelector(".glow .map")');
    assert(
      await evaluate('document.querySelector(".companion") && !!document.querySelector(".trail-light.blue")'),
      "Loading the preview link starts with companions and a blue lantern",
    );
    await finishAnimations(".reveal");
    await finishAnimations(".finished", 0.75);
    assert(
      await evaluate('document.querySelector(".trail-light.detour") && !!document.querySelector(".trail-light.falter")'),
      "The next preview trails show the other two encounters even on a quiet roll",
    );
    await finishAnimations("mask:first-of-type .reveal");
    await evaluate('location.hash = ""');
    await waitFor('!document.querySelector(".finished") && document.querySelectorAll(".reveal").length === 1');
    await checkDurations(openingSeconds);
    await finishAnimations(".reveal", 0.75);
    assert(
      await evaluate(
        '!document.querySelector(".trail-light:is(.companions, .blue, .detour, .falter)") && !!document.querySelector(".finished")',
      ),
      "Clearing the hash restores the opening loop and normal encounter odds without a reload",
    );
    await evaluate('location.hash = "#/encounters"');
    await waitFor('document.querySelectorAll(".journey").length === 2');
    assert(
      await evaluate('!document.querySelector(".finished, .campfire.fading") && document.querySelectorAll(".map .marker").length === 2'),
      "Switching into preview replaces active and fading trails together",
    );
  },
);
