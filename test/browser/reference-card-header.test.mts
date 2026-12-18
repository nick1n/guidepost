import { saveButton, canvasSetup } from "./support/reference-card.mts";
import { runBrowser } from "./support/harness.mts";

await runBrowser(
  { name: "reference-card-header", diagnostics: "document.body.innerText" },
  async ({ base, send, evaluate, waitFor, viewport, frames, key, saveScreenshot, assert }) => {
    await viewport(1280);
    await send("Page.navigate", { url: new URL("/kdm/edit/", base).href });
    await waitFor(`${saveButton}?.disabled === false`);
    await evaluate(canvasSetup);
    await evaluate(
      'window.headerSection = field("Card type", "select").closest("details"); headerSection.querySelector("summary").focus()',
    );
    assert(
      await evaluate('!headerSection.open && headerSection.querySelector("summary .detail").textContent.trim() === "The Watcher, Ability"'),
      "Card header starts collapsed and summarizes the preset and ribbon",
    );
    await key("Enter");
    assert(await evaluate("headerSection.open"), "The keyboard opens Card header");
    assert(
      await evaluate(`(() => {
        const controls = [
          field("Title"), field("Body", "textarea"), field("Apply template", "select"),
          field("Ribbon banner", "select"), field("Card type", "select"), field("Header top"),
          document.querySelector(".watermark-menu > summary"),
        ];
        const borders = controls.map(control => {
          const { borderTopColor, borderTopWidth, borderTopStyle, borderTopLeftRadius } = getComputedStyle(control);
          return [borderTopColor, borderTopWidth, borderTopStyle, borderTopLeftRadius].join(" ");
        });
        return new Set(borders).size === 1;
      })()`),
      "Editor text fields, color inputs, selects, and watermark picker share the same resting border",
    );
    await evaluate(
      'window.edgeRules = field("Add dividers above and below the content", "input"); if (!edgeRules.checked) edgeRules.click()',
    );
    await evaluate(`
      const titleField = field("Title", "input");
      titleField.value = "Devil's Melody";
      titleField.dispatchEvent(new Event("input", { bubbles: true }));
    `);
    assert(
      await evaluate(`headerLines[1].text === "Devil’s Melody" && field("Title", "input").value === "Devil's Melody"`),
      "Title rendering uses the tighter apostrophe glyph and preserves the editable text",
    );
    assert(
      await evaluate("headerLines.length === 2 && headerLines[0].x === 182 && headerLines[1].x === 181"),
      "A ribbon keeps the title and subtitle beside it",
    );
    await evaluate('setSelect("Text alignment", "left"); setSelect("Ribbon banner", "None")');
    assert(
      await evaluate('headerSection.querySelector("summary .detail").textContent.trim() === "None, Ability"'),
      "Removing the ribbon updates the Card header summary",
    );
    await viewport(390, 844);
    await frames();
    await saveScreenshot("ribbonless-left-mobile.png");
    await viewport(1280);
    await frames();
    await saveScreenshot("ribbonless-left-desktop.png");
    assert(
      await evaluate('headerLines.length === 2 && headerLines.every(line => line.align === "left" && line.x === 60)'),
      "Left aligns both ribbonless header lines to the same inset",
    );
    assert(await evaluate("pngMatchesPreview(saveCardPng())"), "The PNG includes the left-aligned ribbonless header");
    for (const alignment of ["balanced", "center", "pretty"]) {
      await evaluate(`setSelect("Text alignment", "${alignment}")`);
      assert(
        await evaluate('headerLines.length === 2 && headerLines.every(line => line.align === "center" && line.x === 336)'),
        `The ribbonless header stays centered with ${alignment} text`,
      );
    }
    await evaluate(`
      window.topColor = field("Header top", "input");
      window.bottomColor = field("Header bottom", "input");
      setSelect("Card type", "Ability");
      setSelect("Body background", "Disorder");
      topColor.value = "#abcdef";
      topColor.dispatchEvent(new Event("input", { bubbles: true }));
    `);
    assert(
      await evaluate(`topColor.value === "#abcdef" && bottomColor.value === "#2365b8"
        && field("Card type", "select").value === "Custom"`),
      "Editing the top color switches to Custom and preserves the bottom color",
    );
    await evaluate(`
      setSelect("Card type", "Ability");
      bottomColor.value = "#123456";
      bottomColor.dispatchEvent(new Event("input", { bubbles: true }));
    `);
    assert(
      await evaluate(`topColor.value === "#24acde" && bottomColor.value === "#123456"
        && field("Card type", "select").value === "Custom"`),
      "Editing the bottom color switches to Custom and preserves the top color",
    );
    await evaluate('setSelect("Card type", "Disorder")');
    assert(
      await evaluate(`topColor.value === "#272727" && bottomColor.value === "#2c2e3b"
        && field("Body background", "select").value === "Disorder"`),
      "Changing type applies both preset header colors and keeps the body background",
    );
    await evaluate('setSelect("Body background", "Paper")');
    assert(
      await evaluate(
        'field("Text alignment", "select").closest("details")?.querySelector("summary").textContent.includes("Body typography")',
      ),
      "Text alignment is inside Body typography",
    );
    await evaluate(`
      window.headerPixels = () => ctx.getImageData(0, 0, 672, 205).data;
      const watermarkTrigger = document.querySelector('summary[aria-labelledby="watermark-label watermark-value"]');
      const watermarks = watermarkTrigger.closest("details");
      watermarkTrigger.click();
      window.watermarkOption = name => [...watermarks.querySelectorAll("label")]
        .find(label => label.textContent.trim() === name)?.querySelector("input");
    `);
    assert(
      await evaluate('watermarkOption("Shadows") && !watermarkOption("Impairment") && !watermarkOption("Severe injury")'),
      "Impairment and severe injury share one watermark choice",
    );
    await frames();
    await evaluate('window.plainHeader = headerPixels(); watermarkOption("Swords").click()');
    await frames();
    assert(
      await evaluate(`headerPixels().some((value, index) => value !== plainHeader[index])
        && field("Card type", "select").value === "Custom"
        && topColor.value === "#272727" && bottomColor.value === "#2c2e3b"`),
      "Editing the watermark switches to Custom, updates the preview, and preserves both colors",
    );
    await evaluate('window.swordsHeader = headerPixels(); watermarkOption("Strain").click()');
    await frames();
    assert(
      await evaluate(`watermarkOption("Swords").checked && watermarkOption("Strain").checked
        && document.getElementById("watermark-value").textContent === "2 selected"
        && headerPixels().some((value, index) => value !== swordsHeader[index])`),
      "Selecting a second watermark adds it without clearing the first",
    );
    assert(await evaluate("pngMatchesPreview(saveCardPng())"), "The PNG includes both selected header watermarks");
    await evaluate(`
      document.querySelector(".watermark-menu summary").click();
      watermarkOption("Strain").focus();
    `);
    assert(
      await evaluate(`(() => {
        const trigger = document.querySelector(".watermark-menu[open] summary");
        if (!trigger) return false;
        const style = getComputedStyle(trigger);
        return style.borderBottomLeftRadius === "0px" && style.borderBottomRightRadius === "0px";
      })()`),
      "The open watermark trigger has square corners where it joins the options panel",
    );
    await key("Escape");
    assert(
      await evaluate(`document.activeElement.matches(".watermark-menu summary")
        && !document.activeElement.closest("details").open`),
      "Escape closes the watermark dropdown and returns focus to its trigger",
    );
    await evaluate('setSelect("Card type", "Ability")');
    assert(
      await evaluate(`watermarkOption("Swords").checked && !watermarkOption("Strain").checked
        && document.getElementById("watermark-value").textContent === "Swords"`),
      "Selecting Ability replaces the custom selection with Swords",
    );
    for (const type of ["Impairment", "Severe Injury"]) {
      await evaluate(`setSelect("Card type", ${JSON.stringify(type)})`);
      assert(await evaluate('watermarkOption("Shadows").checked'), `${type} selects Shadows`);
    }
    assert(
      await evaluate(`Math.abs(document.querySelector(".watermark-menu summary").getBoundingClientRect().right
        - field("Ribbon banner", "select").getBoundingClientRect().right) < 1`),
      "The watermark field and ribbon select align at the right edge",
    );
    const cardTypes = await evaluate<string[]>(
      `[...field("Card type", "select").querySelectorAll('optgroup[label="Standard cards"] > option')].map(option => option.value)`,
    );
    assert(cardTypes.includes("Armor Set"), "Armor Set appears under Standard cards");
    const typesWithStandardHeaders = cardTypes.filter((type) => type !== "Armor Set");
    for (const [ribbon, alignment, titleX, subtitleX] of [
      ["The Watcher", "balanced", 181, 182],
      ["None", "balanced", 336, 336],
      ["None", "left", 60, 60],
    ] as const) {
      await evaluate(`setSelect("Ribbon banner", "${ribbon}"); setSelect("Text alignment", "${alignment}")`);
      for (const type of typesWithStandardHeaders) {
        await evaluate(`setSelect("Card type", ${JSON.stringify(type)})`);
        assert(await evaluate(`field("Ribbon banner", "select").value === "${ribbon}"`), `${type} keeps the ${ribbon} ribbon choice`);
        assert(
          await evaluate(`headerLines.length === 2 && headerLines[1].x === ${titleX} && headerLines[1].y === 138
            && headerLines[0].x === ${subtitleX} && headerLines[0].y === 171`),
          `${type} uses the standard header positions with ${ribbon} and ${alignment} alignment`,
        );
      }
    }
    for (const type of ["Fighting Art", "Secret Fighting Art", "Ability", "Impairment", "Severe Injury", "Strain", "Disorder"]) {
      await evaluate(`setSelect("Card type", ${JSON.stringify(type)})`);
      await evaluate(`window.originalHeader = ctx.getImageData(0, 0, 672, 205).data;
        setValue(field("Header border"), "#123456")`);
      assert(
        await evaluate(`ctx.getImageData(0, 0, 672, 205).data.every((value, index) => value === originalHeader[index])
          && ctx.getImageData(10, 207, 1, 1).data.slice(0, 3).join() === "18,52,86"`),
        `A border edit preserves the ${type} header above the border pixel for pixel`,
      );
    }
    await evaluate('setSelect("Card type", "Require")');
    assert(
      await evaluate('!!field("Header title") && !!field("Header subtitle") && !!field("Footer banner") && !field("Header border")'),
      "Recipes expose title and subtitle colors without a border",
    );
    await evaluate('setValue(field("Header subtitle"), "#123456")');
    assert(
      await evaluate(`field("Card type", "select").value === "Custom recipe"
        && ctx.getImageData(10, 173, 1, 1).data.slice(0, 3).join() === "18,52,86"`),
      "Editing a recipe subtitle fills the band to its lower edge",
    );
    await evaluate('setFooter("Banner"); setValue(field("Footer banner"), "#123456")');
    await frames();
    assert(
      await evaluate('ctx.getImageData(668, 575, 1, 1).data.slice(0, 3).join() === "18,52,86"'),
      "The third recipe color paints the footer banner",
    );
    await evaluate('setSelect("Card type", "Custom")');
    assert(
      await evaluate(`field("Card type", "select").selectedOptions[0].text === "Custom"
        && !!field("Header border")`),
      "Custom restores the standard border control",
    );
  },
);
