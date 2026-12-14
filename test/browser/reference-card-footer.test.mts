import { KD_ICONS } from "#lib/constants.ts";
import { saveButton, canvasSetup } from "./support/reference-card.mts";
import { runBrowser } from "./support/harness.mts";

await runBrowser(
  { name: "reference-card-footer", diagnostics: "document.body.innerText" },
  async ({ base, send, evaluate, waitFor, viewport, frames, key, saveScreenshot, assert }) => {
    await viewport(1280);
    await send("Page.navigate", { url: new URL("/kdm/edit/", base).href });
    await waitFor(`${saveButton}?.disabled === false`);
    await evaluate(canvasSetup);
    await evaluate('setSelect("Body background", "White")');
    await frames();
    const white = await evaluate<number[]>("Array.from(ctx.getImageData(8, 300, 1, 1).data)");
    assert(
      white.every((channel) => channel === 255),
      `The White background renders as opaque white (RGBA ${white.join(", ")})`,
    );
    assert(await evaluate("pngMatchesPreview(saveCardPng())"), "The PNG preserves the pure white background");
    await evaluate('setSelect("Body background", "Paper")');
    await evaluate(
      'window.edgeRules = field("Add dividers above and below the content", "input"); if (!edgeRules.checked) edgeRules.click()',
    );
    await frames();
    await saveScreenshot("outer-dividers-on.png");
    await evaluate("window.withDividers = ctx.getImageData(0, 0, 672, 672).data; edgeRules.click()");
    await frames();
    await saveScreenshot("outer-dividers-off.png");
    const changedRows = await evaluate<number[]>(`(() => {
      const pixels = ctx.getImageData(0, 0, 672, 672).data;
      const stride = 672 * 4;
      const rows = [];
      for (let y = 0; y < 672; y++) {
        const start = y * stride;
        if (pixels.subarray(start, start + stride).some((value, index) => value !== withDividers[start + index])) rows.push(y);
      }
      return rows;
    })()`);
    const bands = changedRows.reduce<number[][]>((groups, row) => {
      const last = groups.at(-1);
      if (last?.at(-1) === row - 1) last.push(row);
      else groups.push([row]);
      return groups;
    }, []);
    assert(
      bands.length === 2 && bands.every((band) => band.length >= 2 && band.length <= 3),
      `Hiding the outer dividers changes only two thin bands (rows: ${changedRows.join(", ")})`,
    );
    // Use text that renders in one call per line for the wrapping checks.
    const shortFooter = "After the attack";
    await evaluate(`setFooter(${JSON.stringify(shortFooter)})`);
    assert(
      await evaluate("footerTop() === 542 && footerLines.length === 1 && footerLines[0].y === 583"),
      "A short footer keeps its panel height and expected text baseline",
    );
    const longFooter = "After the last fighter finishes their attack, move one space and recover a token.";
    const exportPending = await evaluate(`
      window.shortPreview = cardPixels();
      window.shortExport = saveCardPng();
      window.originalEdge = bottomEdge();
      setFooter(${JSON.stringify(longFooter)});
      setValue(field("Title"), "Updated title");
      Promise.resolve().then(() => ${saveButton}.disabled && ${saveButton}.getAttribute("aria-busy") === "true");
    `);
    assert(exportPending, "Save reports that the PNG export is pending while the card remains editable");
    await saveScreenshot("desktop.png");
    await viewport(390, 844);
    await frames();
    await saveScreenshot("mobile.png");
    assert(
      await evaluate(`footerLines.length > 1 && footerLines.map(line => line.text).join(" ") === ${JSON.stringify(longFooter)}
        && footerLines.every(line => line.x === 336 && line.width <= 528)`),
      "A long footer wraps at word boundaries within the card margins",
    );
    assert(
      await evaluate("footerTop() < 542 && footerLines[0].y > footerTop() && footerLines.at(-1).y === 583"),
      "The footer grows upward to fit all lines and keeps the last line at the same position",
    );
    assert(
      await evaluate("bottomEdge().every((value, index) => value === originalEdge[index])"),
      "The expanded footer retains the original bottom edge of the artwork",
    );
    assert(
      await evaluate('pngMatchesPreview(shortExport, shortPreview, "analyze.png")'),
      "A pending PNG export preserves the filename and preview pixels at the time Save was clicked",
    );
    assert(
      await evaluate('pngMatchesPreview(saveCardPng(), cardPixels(), "updated-title.png")'),
      "The next 672 px PNG uses the updated title and matches the edited preview",
    );
    const pngError = 'document.querySelector(".status").textContent.includes("The PNG could not be created.")';
    await evaluate(`
      setValue(field("Title"), "Test PNG retry");
      cardCanvas.toBlob = callback => { window.failPng = () => callback(null); };
    `);
    await evaluate(`${saveButton}.click()`);
    await waitFor('typeof window.failPng === "function"');
    await evaluate('setValue(field("Title"), "Edited during PNG export")');
    await frames();
    await evaluate("window.failPng()");
    await waitFor(`${saveButton}.disabled === false`);
    assert(await evaluate(pngError), "A PNG export failure remains visible when the card was edited during export");
    await evaluate('setValue(field("Title"), "Retried PNG"); delete cardCanvas.toBlob');
    assert(await evaluate(pngError), "Editing the preview keeps a failed PNG export visible");
    assert(await evaluate('pngMatchesPreview(saveCardPng(), cardPixels(), "retried-png.png")'), "Retrying Save PNG uses the new preview");
    assert(await evaluate(`!(${pngError})`), "Retrying Save PNG clears its old error");
    await evaluate(`
      setFooter(${JSON.stringify(shortFooter)});
      window.backgroundPixels = () => ctx.getImageData(0, 209, 60, 333).data;
    `);
    for (const background of ["Paper", "Disorder"]) {
      await evaluate(`setSelect("Body background", ${JSON.stringify(background)})`);
      if (background === "Disorder") await evaluate('field("Invert body").click()');
      await evaluate('window.shownBackground = backgroundPixels(); setFooter("  \\n  ")');
      assert(
        await evaluate('footerLines.length === 0 && field("Footer", "textarea").value.trim() === ""'),
        `A blank footer field hides the footer on ${background}`,
      );
      assert(
        await evaluate("backgroundPixels().every((value, index) => value === shownBackground[index])"),
        `Clearing a single-line footer preserves the ${background} background above it`,
      );
      await evaluate(`setFooter(${JSON.stringify(shortFooter)})`);
    }
    await evaluate('field("Invert body").click()');
    await evaluate(`setFooter(${JSON.stringify(longFooter)})`);
    await evaluate('window.balancedFirstWidth = footerLines[0].width; setSelect("Text alignment", "center")');
    assert(
      await evaluate('footerLines[0].width > balancedFirstWidth && footerLines.every(line => line.align === "center")'),
      "Centered fits more words in the first line than Balanced for uneven wraps",
    );
    await evaluate('window.centeredLastWidth = footerLines.at(-1).width; setSelect("Text alignment", "pretty")');
    assert(
      await evaluate(
        'footerLines.at(-1).width > centeredLastWidth && footerLines.every(line => line.align === "center" && line.width <= 528)',
      ),
      "Pretty gives the short final footer line more room",
    );
    await evaluate('setSelect("Text alignment", "left")');
    assert(
      await evaluate('footerLines.length > 1 && footerLines.every(line => line.align === "left" && line.x === 72)'),
      "Left aligns both wrapped footer lines to the same inset",
    );
    await evaluate(`setFooter("W".repeat(90))`);
    assert(
      await evaluate(`footerLines.map(line => line.text).join("") === "W".repeat(90) && footerLines.every(line => line.width <= 528)`),
      "An unbroken footer also wraps within the card margins",
    );
    await evaluate(`setFooter("Monster's attack. Lion's instinct.")`);
    assert(
      await evaluate(`footerLines.map(line => line.text).join(" ") === "Monster’s attack. Lion’s instinct."
        && field("Footer", "textarea").value === "Monster's attack. Lion's instinct."`),
      "Footer rendering uses the tighter apostrophe glyph and preserves the editable text",
    );
    await evaluate('setSelect("Body background", "Paper"); setFooter("FirstSecond")');
    await evaluate(`
      const footerField = field("Footer", "textarea");
      footerField.focus();
      footerField.setSelectionRange(5, 5);
    `);
    await key("Enter");
    assert(
      await evaluate(`footerTop() === 499 && footerLines.map(line => line.text).join("\\n") === "First\\nSecond"`),
      "Enter inserts a line break and grows the footer",
    );
    assert(await evaluate("pngMatchesPreview(saveCardPng())"), "The PNG preserves the footer’s manual line break");
    await evaluate('setFooter(Array(12).fill("X").join("\\n"))');
    assert(
      await evaluate(`!${saveButton}.disabled
        && document.querySelector(".status").textContent.includes("Shorten the footer text")`),
      "An oversized footer shows a warning and allows PNG export",
    );
    assert(await evaluate("pngMatchesPreview(saveCardPng())"), "The PNG matches the preview with an oversized footer");
    await evaluate('setFooter("")');
    assert(
      await evaluate('footerLines.length === 0 && !document.querySelector(".status").textContent.trim()'),
      "Clearing an oversized footer hides it and clears its warning",
    );
    await evaluate(`
      window.cardTextRuns = [];
      const paint = ctx.fillText;
      ctx.fillText = function(text, x, y, ...rest) {
        cardTextRuns.push({ text, y, font: this.font });
        return paint.call(this, text, x, y, ...rest);
      };
      setValue(field("Title"), ":craft: **Updated title**");
      setValue(field("Subtitle"), "Use :activation:");
      setFooter(":craft: **Forge again** *then rest* :armor-10:");
    `);
    assert(
      await evaluate(`(() => {
        const icons = cardTextRuns.filter(run => run.font.includes("KD Icons"));
        return icons.some(run => run.text === ${JSON.stringify(KD_ICONS.craft)} && run.y < 155)
          && icons.some(run => run.text === ${JSON.stringify(KD_ICONS.activation)} && run.y >= 155 && run.y < 209)
          && icons.some(run => run.text === ${JSON.stringify(KD_ICONS.craft)} && run.y >= 499)
          && icons.some(run => run.text === ${JSON.stringify(KD_ICONS.armor)} && run.y >= 499);
      })()`),
      "The title, subtitle, and footer draw shortcode glyphs with the icon font",
    );
    assert(
      await evaluate(`cardTextRuns.some(run => run.text === "Updated title" && run.y < 155 && /bold|700/.test(run.font))
        && cardTextRuns.some(run => run.text === "Forge again" && run.y >= 499 && /bold|700/.test(run.font))
        && cardTextRuns.some(run => run.text === "then rest" && run.y >= 499 && run.font.includes("italic"))`),
      "The title and footer render inline Markdown emphasis alongside icons",
    );
    assert(await evaluate("pngMatchesPreview(saveCardPng())"), "The PNG includes the title and footer icons shown in the preview");
    await evaluate('cardCanvas.scrollIntoView({ block: "start", behavior: "instant" })');
    await frames();
    await saveScreenshot("header-footer-icons.png");

    await evaluate('applyTemplate("c"); chooseTemplateAction("Replace all fields")');
    await waitFor(`${saveButton}?.disabled === false`);
    await evaluate('setValue(field("Body", "textarea"), "")');
    await frames();
    await evaluate(`
      window.recipeBody = ctx.getImageData(0, 599, 672, 73).data;
      setFooter(":craft: 1");
    `);
    await frames();
    assert(
      await evaluate(`(() => {
        const gold = (x, y) => {
          const [red, green, blue] = ctx.getImageData(x, y, 1, 1).data;
          return red > 180 && green > 150 && blue < 90;
        };
        const hasInk = (x, width) => ctx.getImageData(x, 563, width, 26).data.some((red, i) => i % 4 === 0 && red < 115);
        return gold(671, 554) && gold(671, 598) && gold(532, 576)
          && !gold(532, 554) && !gold(531, 576) && !gold(671, 599)
          && hasInk(554, 24) && hasInk(587, 14);
      })()`),
      "A crafting footer draws the gold right-edge banner with the craft icon and number",
    );
    assert(
      await evaluate("ctx.getImageData(0, 599, 672, 73).data.every((value, index) => value === recipeBody[index])"),
      "The recipe background continues below the footer banner",
    );
    assert(await evaluate("pngMatchesPreview(saveCardPng())"), "The PNG includes the crafting footer banner");

    await evaluate('cardTextRuns.length = 0; setFooter(":cra")');
    await frames();
    await evaluate('setFooter(":craf")');
    await frames();
    assert(
      await evaluate(`(() => {
        const before = cardTextRuns.find(run => run.text === ":cra");
        const after = cardTextRuns.find(run => run.text === ":craf");
        return before && after && before.y === after.y;
      })()`),
      "Adding a taller letter keeps recipe footer text on the same baseline",
    );

    await evaluate('cardTextRuns.length = 0; setFooter("First line\\nSecond longer line")');
    await frames();
    assert(
      await evaluate(`(() => {
        const first = cardTextRuns.find(run => run.text === "First line");
        const second = cardTextRuns.find(run => run.text === "Second longer line");
        const rightPadding = ctx.getImageData(612, 517, 60, 82).data;
        return second?.y > first?.y && rightPadding.every((value, i) => value === [210, 181, 43, 255][i % 4]);
      })()`),
      "Recipe footer line breaks grow the banner upward and leave a 60 px right inset",
    );
    await evaluate('cardTextRuns.length = 0; setFooter("W".repeat(60))');
    await frames();
    assert(
      await evaluate(`(() => {
        const lines = cardTextRuns.filter(run => /^W+$/.test(run.text));
        return new Set(lines.map(({ y }) => y)).size > 1 && lines.map(({ text }) => text).join("") === "W".repeat(60);
      })()`),
      "An unbroken recipe footer wraps without dropping text",
    );
    assert(await evaluate("pngMatchesPreview(saveCardPng())"), "PNG export includes the wrapped recipe footer");
  },
);
