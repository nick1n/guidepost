import { runBrowser } from "./support/harness.mts";
import { canvasSetup, saveButton } from "./support/reference-card.mts";

await runBrowser(
  { name: "reference-card-fists", diagnostics: "document.body.innerText" },
  async ({ base, send, evaluate, waitFor, viewport, frames, saveScreenshot, assert }) => {
    await viewport(1280);
    await send("Page.navigate", { url: new URL("/kdm/edit/", base).href });
    await waitFor(`${saveButton}?.disabled === false`);
    await evaluate(canvasSetup);
    await evaluate(`
      field("Card type", "select").closest("details").open = true;
      setSelect("Card type", "Fighting Art");
      setSelect("Ribbon banner", "None");
      setValue(field("Title"), "Martyr");
      setValue(field("Subtitle"), "");
      document.querySelector(".watermark-menu").open = true;
      window.headerPixels = () => ctx.getImageData(0, 0, 672, 205).data;
      window.toggleWatermark = name => field(name).click();
    `);
    await frames();
    await evaluate("void (window.redHeader = headerPixels())");
    await saveScreenshot("preset-red.png");
    await viewport(390, 844);
    await frames();
    await saveScreenshot("preset-red-mobile.png");
    await viewport(1280);
    await frames();
    await evaluate('setValue(field("Header top"), "#f66b5d")');
    await frames();
    await saveScreenshot("edited-red.png");
    await viewport(390, 844);
    await frames();
    await saveScreenshot("edited-red-mobile.png");
    await viewport(1280);
    await frames();
    const redEdit = await evaluate<number>(
      "headerPixels().reduce((max, value, index) => Math.max(max, Math.abs(value - redHeader[index])), 0)",
    );
    assert(redEdit <= 2, `A one-step red color change keeps the same Fists artwork (maximum channel change ${redEdit})`);

    const cases = [
      ["dark", "#232349", "#10101a"],
      ["midtone", "#767676", "#767676"],
      ["light", "#ebe0cf", "#ddcbaa"],
    ] as const;
    for (const [name, top, bottom] of cases) {
      await evaluate(`
        setValue(field("Header top"), "${top}");
        setValue(field("Header bottom"), "${bottom}");
        toggleWatermark("Fists");
      `);
      await frames();
      await evaluate('window.plainHeader = headerPixels(); toggleWatermark("Fists")');
      await frames();
      const contrast = await evaluate<{ darkened: number; lightened: boolean }>(`
        (() => {
          const pixels = headerPixels();
          let darkened = 0;
          for (let index = 0; index < pixels.length; index += 4) {
            const changes = [0, 1, 2].map(channel => plainHeader[index + channel] - pixels[index + channel]);
            if (changes.some(change => change < 0)) return { darkened, lightened: true };
            if (Math.max(...changes) >= 2) darkened++;
          }
          return { darkened, lightened: false };
        })()
      `);
      assert(!contrast.lightened && contrast.darkened > 10000, `Fists visibly darken the ${name} header`);
      await saveScreenshot(`${name}-desktop.png`);
      await viewport(390, 844);
      await frames();
      await saveScreenshot(`${name}-mobile.png`);
      await viewport(1280);
      await frames();
      if (name === "midtone") {
        await evaluate(`
          window.midtoneHeader = headerPixels();
          setValue(field("Header top"), "#757575");
          setValue(field("Header bottom"), "#757575");
        `);
        await frames();
        assert(
          await evaluate("headerPixels().every((value, index) => Math.abs(value - midtoneHeader[index]) <= 2)"),
          "A one-step gray color change does not flip the Fists tone",
        );
      }
    }
    assert(await evaluate("pngMatchesPreview(saveCardPng())"), "The custom Fists watermark is included in the PNG");
    await evaluate(`
      setValue(field("Header top"), "#aaaaaa");
      setValue(field("Header bottom"), "#aaaaaa");
      toggleWatermark("Fists");
      window.watermarkStrength = () => {
        const pixels = headerPixels();
        const counts = new Uint32Array(256);
        for (let index = 0; index < pixels.length; index += 4) {
          const darkness = 170 - pixels[index];
          if (darkness > 0) counts[darkness]++;
        }
        return counts.indexOf(Math.max(...counts));
      };
    `);
    const strengths = new Map<string, number>();
    for (const name of ["Shadows", "Fists", "Swords", "Strain", "Watcher"]) {
      await evaluate(`toggleWatermark("${name}")`);
      await frames();
      strengths.set(name, await evaluate<number>("watermarkStrength()"));
      if (name === "Watcher") {
        await evaluate('window.watcherHeader = headerPixels(); setValue(field("Header border"), "#cab28b")');
        await frames();
        assert(
          await evaluate("headerPixels().every((value, index) => value === watcherHeader[index])"),
          "Changing the border leaves the Watcher watermark at the same opacity",
        );
      }
      await saveScreenshot(`watermark-${name.toLowerCase()}-desktop.png`);
      await viewport(390, 844);
      await frames();
      await saveScreenshot(`watermark-${name.toLowerCase()}-mobile.png`);
      await viewport(1280);
      await evaluate(`toggleWatermark("${name}")`);
    }
    const shadows = strengths.get("Shadows")!;
    assert(shadows >= 16 && shadows <= 18, `Shadows keeps its original darkness (${shadows} levels)`);
    for (const [name, strength] of strengths) {
      assert(Math.abs(strength - shadows) <= 1, `${name} matches Shadows (${strength} vs ${shadows} levels)`);
    }
    await evaluate('setSelect("Card type", "Fighting Art"); setValue(field("Subtitle"), "")');
    await frames();
    assert(
      await evaluate("headerPixels().every((value, index) => value === redHeader[index])"),
      "Selecting Fighting Art restores the red preset",
    );
    for (const type of ["Ability", "Impairment", "Severe Injury", "Strain"]) {
      await evaluate(`
        setSelect("Card type", "${type}");
        setValue(field("Subtitle"), "");
      `);
      await frames();
      await evaluate(`
        window.presetPixels = headerPixels();
        {
          const top = field("Header top");
          const color = parseInt(top.value.slice(1), 16) ^ 1;
          setValue(top, "#" + color.toString(16).padStart(6, "0"));
        }
      `);
      await frames();
      assert(
        await evaluate("headerPixels().every((value, index) => Math.abs(value - presetPixels[index]) <= 2)"),
        `A one-step color edit keeps the ${type} watermark and gradient consistent`,
      );
    }
  },
);
