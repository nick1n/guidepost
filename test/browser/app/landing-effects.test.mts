import { runBrowser } from "../support/harness.mts";

await runBrowser(
  {
    name: "landing-effects",
    diagnostics: `({
      effects: sessionStorage.getItem("guidepost:effects"),
      glass: document.documentElement.dataset.glass,
      lights: document.querySelectorAll(".trail-light").length,
      trails: document.querySelectorAll(".map .marker").length,
    })`,
  },
  async ({ base, send, evaluate, waitFor, assert, frames, activate, activateMenuButton, key, reload, viewport }) => {
    await viewport(820, 1180, true);
    await send("Emulation.setEmulatedMedia", {
      features: [
        { name: "prefers-reduced-motion", value: "no-preference" },
        { name: "prefers-reduced-transparency", value: "no-preference" },
      ],
    });
    // Feed the frame sampler a consistently slow clock without slowing down CSS animations.
    const slow = await send("Page.addScriptToEvaluateOnNewDocument", {
      source: `(() => {
        const request = window.requestAnimationFrame.bind(window);
        let previous, time = 0;
        window.requestAnimationFrame = callback => request(now => {
          if (now !== previous) time += 50;
          previous = now;
          callback(time);
        });
      })()`,
    });
    await send("Page.navigate", { url: new URL("/#/encounters", base).href });
    await waitFor('sessionStorage.getItem("guidepost:effects") === "single"');
    await send("Page.removeScriptToEvaluateOnNewDocument", { identifier: slow.identifier });
    const oneTrail = 'document.querySelectorAll(".map .marker").length === 1 && document.querySelectorAll(".trail-light").length === 1';
    assert(
      await evaluate(`document.documentElement.dataset.glass === "false" && ${oneTrail} && !!document.querySelector(".companion") &&
        !document.querySelector(".glow-source.pulse, .glow-source.candle, .lantern-core") &&
        document.querySelector(".glow-source.flicker").getAnimations()[0].playState === "running"`),
      "Sustained slow frames leave one illuminated trail and the guidepost flicker",
    );
    await evaluate('document.querySelector(".reveal").getAnimations()[0].finish()');
    await frames();
    assert(
      await evaluate('!!document.querySelector(".finished .marker") && !document.querySelector(".trail-light")'),
      "The next light waits for the previous trail to fade",
    );
    await evaluate('document.querySelector(".finished").getAnimations()[0].finish()');
    await frames();
    assert(await evaluate(`${oneTrail} && !!document.querySelector(".trail-light.blue")`), "The next encounter takes the same slot");

    await activate("Extinguish the guidepost lantern");
    await evaluate('document.querySelector(".guidepost image").getAnimations()[0].finish()');
    await waitFor('document.querySelector(".landing.is-brighter .guidepost[aria-disabled=false]")');
    await activate("Open menu");
    await activateMenuButton("Site settings");
    await activateMenuButton("Glass effects");
    await waitFor('document.documentElement.dataset.glass === "true"');
    await key("Escape");
    await waitFor('!document.querySelector("dialog[data-swipe-ignore]").open');
    await reload();
    await waitFor('document.querySelector(".trail-light")');
    assert(
      await evaluate(`${oneTrail} && document.documentElement.dataset.glass === "true" && !document.querySelector(".glow-source.pulse")`),
      "A reload keeps the manual glass choice and the tab's reduced lantern and trail count",
    );

    await viewport(320, 568);
    await activate("Open menu");
    await activateMenuButton("Site settings");
    await activateMenuButton("Glass effects");
    await waitFor('document.documentElement.dataset.glass === "false"');
    await evaluate("document.querySelector('.preferences input[value=auto]:checked').focus()");
    await key("ArrowLeft", "ArrowLeft", 37);
    assert(
      await evaluate(`document.activeElement.matches('input[value=high]:checked') && document.documentElement.dataset.glass === "false" &&
        document.querySelectorAll(".trail-light").length === 2 &&
        [".glow-source.pulse", ".glow-source.candle", ".lantern-core"].every(selector =>
          document.querySelector(selector)?.getAnimations()[0]?.effect.getTiming().easing.startsWith("steps("))`),
      "High restores both trails and paced lantern layers while keeping an explicit glass choice",
    );
    await key("ArrowLeft", "ArrowLeft", 37);
    assert(
      await evaluate(
        `document.activeElement.matches('input[value=low]:checked') && ${oneTrail} && !document.querySelector(".lantern-core")`,
      ),
      "Low switches to the lighter scene immediately",
    );
    await key("ArrowRight", "ArrowRight", 39);
    await key("ArrowRight", "ArrowRight", 39);
    assert(
      await evaluate(
        `document.activeElement.matches('input[value=auto]:checked') && ${oneTrail} && !document.querySelector(".lantern-core")`,
      ),
      "Returning to Auto restores the tab's measured quality",
    );

    const select = async (value: "high" | "low") => {
      await evaluate(`document.querySelector('.preferences input[value=${value}]').click()`);
      await frames();
    };
    await select("high");
    await evaluate(`(() => {
      const [moving, ending] = document.querySelectorAll(".reveal");
      moving.getAnimations()[0].currentTime = 10000;
      ending.getAnimations()[0].finish();
    })()`);
    await waitFor('document.querySelector(".finished")');
    await select("low");
    assert(
      await evaluate(`${oneTrail} && document.querySelector(".reveal").getAnimations()[0].currentTime >= 9900`),
      "Switching to Low keeps the traveler in place when the other trail is fading",
    );
    await select("high");
    await evaluate('document.querySelector(".reveal").getAnimations()[0].finish()');
    await waitFor('document.querySelectorAll(".finished").length === 2');
    await select("low");
    assert(
      await evaluate(
        'document.querySelectorAll(".map .marker").length === 1 && document.querySelectorAll(".campfire.fading").length === 1',
      ),
      "Low keeps just one fading trail and its ember",
    );
    await evaluate('document.querySelector(".finished").getAnimations()[0].finish()');
    await frames();
    assert(await evaluate(oneTrail), "A single light takes over once the remaining trail fades");
  },
);
