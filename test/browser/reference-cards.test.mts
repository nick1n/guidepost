import { runBrowser } from "./support/harness.mts";

const template = 'document.querySelector("select:has(option[value=analyze])")';
const title = "document.querySelector('input[maxlength=\"90\"]')";
const dialog = 'document.querySelector("dialog[open]")';
const saveButton = 'document.querySelector("main header button")';
const fits = '!document.querySelector(".status").textContent.trim()';
const controls = `
  window.field = (name, tag = "input") => [...document.querySelectorAll("label")]
    .find(label => label.textContent.trim() === name
      || [...label.childNodes].some(node => node.nodeType === Node.TEXT_NODE && node.textContent.trim() === name))
    ?.querySelector(tag);
  window.setValue = (element, value, event = "input") => {
    element.value = value;
    element.dispatchEvent(new Event(event, { bubbles: true }));
  };
  window.setSelect = (name, value) => setValue(field(name, "select"), value, "change");
  window.applyTemplate = id => setValue(${template}, id, "change");
  window.chooseTemplateAction = name => [...${dialog}.querySelectorAll("button")]
    .find(button => button.textContent.trim() === name).click();
`;

await runBrowser(
  { name: "reference-card-templates", diagnostics: "document.body.innerText" },
  async ({ base, send, evaluate, waitFor, viewport, key, frames, settle, saveScreenshot, assert }) => {
    await viewport(1280);
    await send("Page.navigate", { url: new URL("/kdm/reference-card/", base).href });
    await waitFor(`${saveButton}?.disabled === false`);
    await evaluate(controls);
    assert(
      await evaluate(`${title}.value === "Analyze"
        && document.querySelector("textarea").value.includes("reveal the top [deck-ai] card")
        && [...document.querySelectorAll("main select")].some(select => select.value === "Ability")`),
      "The editor opens with the Analyze ability",
    );
    assert(
      await evaluate(`(() => {
        const root = document.documentElement;
        const density = root.dataset.density;
        root.dataset.density = "comfortable";
        const minimum = parseFloat(getComputedStyle(root).getPropertyValue("--size-control"));
        const controls = document.querySelectorAll("main summary, main .toggle, main select, main button");
        const fits = [...controls].every(control => control.getBoundingClientRect().height >= minimum);
        root.dataset.density = density;
        return fits;
      })()`),
      "Editor disclosure, checkbox rows, selects, and buttons meet the global density minimum",
    );
    await evaluate(`${template}.focus()`);
    await evaluate("document.fonts.ready.then(() => null)");
    await settle("main");
    await saveScreenshot("desktop.png");
    await viewport(390, 844);
    await frames();
    await saveScreenshot("mobile.png");
    await viewport(1280);

    await key("ArrowDown", "ArrowDown", 40);
    assert(await evaluate(`${template}.value === "analyze" && ${title}.value === "Analyze"`), "The first down arrow selects Analyze");
    await key("ArrowDown", "ArrowDown", 40);
    assert(await evaluate(`${template}.value === "martyr" && ${title}.value === "Martyr"`), "The second down arrow advances to Martyr");
    await key("ArrowUp", "ArrowUp", 38);
    assert(await evaluate(`${template}.value === "analyze" && ${title}.value === "Analyze"`), "Up arrow returns to Analyze");

    await evaluate('applyTemplate("devils-melody")');
    const melodyContent = await evaluate<string>('field("Body", "textarea").value');
    assert(
      await evaluate(`field("Footer", "textarea").value === "- At the start of each round -" && ${fits}`),
      "Devil’s Melody includes its timing footer and fits the card",
    );

    await evaluate(`applyTemplate("glass-mask"); setValue(${title}, "My title"); applyTemplate("devils-melody")`);
    assert(await evaluate(`Boolean(${dialog}) && ${title}.value === "My title"`), "Selecting a template with edits opens confirmation");
    await saveScreenshot("confirmation.png");
    await key("Escape");
    assert(
      await evaluate(
        `!${dialog} && ${template}.value === "glass-mask" && ${title}.value === "My title" && document.activeElement === ${template}`,
      ),
      "Escape cancels and returns focus and selection to the previous template",
    );
    await settle("dialog");
    await evaluate('applyTemplate("devils-melody"); chooseTemplateAction("Keep my edits")');
    assert(
      await evaluate(
        `${template}.value === "devils-melody" && ${title}.value === "My title" && document.querySelector("textarea").value === ${JSON.stringify(melodyContent)}`,
      ),
      "Keeping edits applies the newly selected template to untouched fields",
    );
    await settle("dialog");
    await evaluate('applyTemplate("analyze"); chooseTemplateAction("Replace all fields")');
    assert(
      await evaluate(`${template}.value === "analyze" && ${title}.value === "Analyze"`),
      "Replacing all fields applies the selected template",
    );
    await settle("dialog");
    for (const side of [
      {
        id: "knocked-down-survivors",
        subtitle: "(During Survivors' Turn)",
        bodyStart: "If you were in the middle of your attack",
        footerStart: "Discard and stand",
      },
      {
        id: "knocked-down-monster",
        subtitle: "(During Monster's Turn)",
        bodyStart: "Turn your miniature on its side.",
        footerStart: "Flip over",
      },
    ]) {
      await evaluate(`
        applyTemplate(${JSON.stringify(side.id)});
      `);
      const fields = await evaluate<{
        title: string;
        subtitle: string;
        body: string;
        footer: string;
        outline: boolean;
        fits: boolean;
      }>(`({ title: field("Title").value, subtitle: field("Subtitle").value, body: field("Body", "textarea").value,
        footer: field("Footer", "textarea").value, outline: field("Outline body text").checked, fits: ${fits} })`);
      assert(
        fields.title === "Knocked Down" &&
          fields.subtitle === side.subtitle &&
          fields.body.startsWith(side.bodyStart) &&
          fields.footer.startsWith(side.footerStart) &&
          fields.fits,
        `The Knocked Down template ${side.subtitle} loads its own copy and fits the card`,
      );
      assert(fields.outline, `The Knocked Down template ${side.subtitle} enables Outline body text`);
    }
    await saveScreenshot("knocked-down-desktop.png");
    await viewport(390, 844);
    await frames();
    await saveScreenshot("knocked-down-mobile.png");

    await evaluate('applyTemplate("armored-fist")');
    await frames();
    assert(
      await evaluate(`${title}.value === "Armored Fist"
        && field("Body", "textarea").value.startsWith("Requires Fist & Tooth Proficiency\\n---\\n")
        && field("Footer", "textarea").value === "- When You Attack -"
        && ${fits}`),
      "The Armored Fist template loads its requirement, divider, and footer",
    );
    await saveScreenshot("armored-fist-mobile.png");
    await viewport(1280);
    await frames();
    await saveScreenshot("armored-fist-desktop.png");
    const sections = await evaluate<number[]>(`(() => {
      const width = 528;
      const height = 333;
      const pixels = document.querySelector("canvas").getContext("2d").getImageData(72, 209, width, height).data;
      const dividers = [];
      const ink = [];
      for (let y = 0; y < height; y++) {
        const start = y * width * 4;
        const edge = pixels[start];
        if (edge < pixels[0] && pixels[start - width * 4] === pixels[0]) dividers.push(y + 1);
        if (pixels.subarray(start, start + width * 4).some((value, index) => index % 4 === 0 && value < 128)) {
          ink.push(y + 0.5);
        }
      }
      return dividers.slice(1).map((bottom, index) => {
        const top = dividers[index];
        const rows = ink.filter(y => y > top && y < bottom);
        return (rows[0] + rows.at(-1) - top - bottom) / 2;
      });
    })()`);
    assert(
      sections.length === 2 && sections.every((offset) => Math.abs(offset) <= 1.5),
      `Both Armored Fist text sections are centered between dividers (offsets in px: ${sections.join(", ")})`,
    );

    await evaluate('applyTemplate("broken-rib")');
    await frames();
    await saveScreenshot("broken-rib-desktop.png");
    await viewport(390, 844);
    await frames();
    await saveScreenshot("broken-rib-mobile.png");
    assert(
      await evaluate(`${title}.value === "Broken Rib" && field("Text size preset", "select").value === "Large" && ${fits}`),
      "The Broken Rib template loads at Large and fits the card",
    );
    await evaluate(`
      applyTemplate("glass-mask");
      setSelect("Card type", "Strain");
      applyTemplate("analyze");
      chooseTemplateAction("Keep my edits");
    `);
    assert(
      await evaluate(`${title}.value === "Analyze"
        && field("Card type", "select").value === "Strain"
        && field("Header top").value === "#f76b5d"
        && field("Header bottom").value === "#9a302d"
        && document.getElementById("watermark-value").textContent === "2 selected"`),
      "Keeping edits preserves the chosen Strain header preset when a new template supplies different colors",
    );
  },
);

await runBrowser(
  { name: "reference-card-footer", diagnostics: "document.body.innerText" },
  async ({ base, send, evaluate, waitFor, viewport, frames, key, saveScreenshot, assert }) => {
    await viewport(1280);
    await send("Page.navigate", { url: new URL("/kdm/reference-card/", base).href });
    await waitFor(`${saveButton}?.disabled === false`);
    await evaluate(`
      ${controls}
      window.cardCanvas = document.querySelector("canvas");
      window.ctx = cardCanvas.getContext("2d");
      window.footerLines = [];
      window.headerLines = [];
      window.setFooter = text => setValue(field("Footer", "textarea"), text);
      window.saveCardPng = () => new Promise((resolve, reject) => {
        const click = HTMLAnchorElement.prototype.click;
        const restore = () => {
          clearTimeout(timeout);
          HTMLAnchorElement.prototype.click = click;
        };
        const timeout = setTimeout(() => {
          restore();
          reject(new Error("No PNG download started"));
        }, 8000);
        HTMLAnchorElement.prototype.click = function() {
          if (!this.download) return click.call(this);
          restore();
          // Start reading before the editor can revoke the download URL.
          resolve(fetch(this.href).then(async response => ({ name: this.download, blob: await response.blob() })));
        };
        ${saveButton}.click();
      });
      window.cardPixels = () => ctx.getImageData(0, 0, 672, 672).data;
      window.pngMatchesPreview = async (download, preview = cardPixels(), filename) => {
        const { blob, name } = await download;
        if (blob.type !== "image/png" || (filename && name !== filename)) return false;
        const image = await createImageBitmap(blob);
        try {
          const copy = document.createElement("canvas");
          copy.width = copy.height = 672;
          const exported = copy.getContext("2d");
          exported.drawImage(image, 0, 0);
          return image.width === 672 && image.height === 672
            && exported.getImageData(0, 0, 672, 672).data.every((value, index) => value === preview[index]);
        } finally {
          image.close();
        }
      };
      const clearRect = ctx.clearRect;
      ctx.clearRect = function(...args) {
        footerLines.length = 0;
        headerLines.length = 0;
        clearRect.call(this, ...args);
      };
      const fillText = ctx.fillText;
      ctx.fillText = function(text, x, y, ...args) {
        if (y < 209) headerLines.push({ text, x, y, align: this.textAlign });
        if (this.font.startsWith("39px") && this.font.includes("Card Silverado Medium")) {
          footerLines.push({ text, x, y, width: this.measureText(text).width, align: this.textAlign });
        }
        fillText.call(this, text, x, y, ...args);
      };
      window.footerTop = () => {
        const edge = ctx.getImageData(0, 209, 1, 463).data;
        return 209 + edge.findIndex((value, index) => index % 4 === 0 && value < 120) / 4;
      };
      window.bottomEdge = () => ctx.getImageData(0, 671, 672, 1).data;
      window.edgeRules = field("Add dividers above and below the content", "input");
      if (!edgeRules.checked) edgeRules.click();
    `);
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
    assert(
      changedRows.length === 4 && changedRows[1] === changedRows[0] + 1 && changedRows[3] === changedRows[2] + 1,
      `Hiding the outer dividers changes only their four pixel rows (changed: ${changedRows.length})`,
    );
    await evaluate('setFooter("After your turn")');
    assert(
      await evaluate("footerTop() === 542 && footerLines.length === 1 && footerLines[0].y === 585"),
      "A short footer keeps its panel height with the text raised by two pixels",
    );
    const longFooter = "After the last survivor finishes their attack, move one space and recover a token.";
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
      await evaluate("footerTop() < 542 && footerLines[0].y > footerTop() && footerLines.at(-1).y === 585"),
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
    await evaluate(`
      setValue(field("Title"), "Test PNG retry");
      cardCanvas.toBlob = callback => callback(null);
    `);
    await evaluate(`${saveButton}.click()`);
    await waitFor('document.querySelector(".status").textContent.includes("The PNG could not be created.")');
    await evaluate('setValue(field("Title"), "Retried PNG"); delete cardCanvas.toBlob');
    assert(
      await evaluate('document.querySelector(".status").textContent.includes("The PNG could not be created.")'),
      "Editing the preview keeps a failed PNG export visible",
    );
    assert(await evaluate('pngMatchesPreview(saveCardPng(), cardPixels(), "retried-png.png")'), "Retrying Save PNG uses the new preview");
    assert(
      await evaluate('!document.querySelector(".status").textContent.includes("The PNG could not be created.")'),
      "Retrying Save PNG clears its old error",
    );
    await evaluate(`
      setFooter("After your turn");
      window.bodyPixels = () => ctx.getImageData(0, 209, 672, 333).data;
    `);
    for (const background of ["Paper", "Disorder (Light)"]) {
      await evaluate(`setSelect("Body background", ${JSON.stringify(background)})`);
      await evaluate('window.shownBody = bodyPixels(); setFooter("  \\n  ")');
      assert(
        await evaluate('footerLines.length === 0 && field("Footer", "textarea").value.trim() === ""'),
        `A blank footer field hides the footer on ${background}`,
      );
      assert(
        await evaluate("bodyPixels().every((value, index) => value === shownBody[index])"),
        `Clearing a single-line footer preserves the main text and ${background} background positions`,
      );
      await evaluate('setFooter("After your turn")');
    }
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
    await evaluate(`setFooter("Monster's turn. Survivors' turn.")`);
    assert(
      await evaluate(`footerLines.map(line => line.text).join(" ") === "Monster’s turn. Survivors’ turn."
        && field("Footer", "textarea").value === "Monster's turn. Survivors' turn."`),
      "Footer rendering uses the tighter apostrophe glyph and preserves the editable text",
    );
    await evaluate(`
      const titleField = field("Title", "input");
      titleField.value = "Devil's Melody";
      titleField.dispatchEvent(new Event("input", { bubbles: true }));
    `);
    assert(
      await evaluate(`headerLines[0].text === "Devil’s Melody" && field("Title", "input").value === "Devil's Melody"`),
      "Title rendering uses the tighter apostrophe glyph and preserves the editable text",
    );
    assert(
      await evaluate("headerLines.length === 2 && headerLines[0].x === 181 && headerLines[1].x === 182"),
      "A ribbon keeps the title and subtitle beside it",
    );
    await evaluate('setSelect("Ribbon banner", "None")');
    await frames();
    await saveScreenshot("ribbonless-left-mobile.png");
    await viewport(1280);
    await frames();
    await saveScreenshot("ribbonless-left-desktop.png");
    assert(
      await evaluate('headerLines.length === 2 && headerLines.every(line => line.align === "left" && line.x === 68)'),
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
      window.topColor = field("Header top", "input");
      window.bottomColor = field("Header bottom", "input");
      setSelect("Card type", "Ability");
      setSelect("Body background", "Disorder (Light)");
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
        && field("Body background", "select").value === "Disorder (Light)"`),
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
    for (const type of ["Impairment", "Severe injury"]) {
      await evaluate(`setSelect("Card type", ${JSON.stringify(type)})`);
      assert(await evaluate('watermarkOption("Shadows").checked'), `${type} selects Shadows`);
    }
    assert(
      await evaluate(`Math.abs(document.querySelector(".watermark-menu summary").getBoundingClientRect().right
        - field("Ribbon banner", "select").getBoundingClientRect().right) < 1`),
      "The watermark field fits in the same column as the ribbon select",
    );
    const cardTypes = await evaluate<string[]>('[...field("Card type", "select").options].map(option => option.value)');
    for (const [ribbon, alignment, titleX, subtitleX] of [
      ["Watcher", "balanced", 181, 182],
      ["None", "balanced", 336, 336],
      ["None", "left", 68, 68],
    ] as const) {
      await evaluate(`setSelect("Ribbon banner", "${ribbon}"); setSelect("Text alignment", "${alignment}")`);
      for (const type of cardTypes) {
        await evaluate(`setSelect("Card type", ${JSON.stringify(type)})`);
        assert(await evaluate(`field("Ribbon banner", "select").value === "${ribbon}"`), `${type} keeps the ${ribbon} ribbon choice`);
        assert(
          await evaluate(`headerLines.length === 2 && headerLines[0].x === ${titleX} && headerLines[0].y === 138
            && headerLines[1].x === ${subtitleX} && headerLines[1].y === 171`),
          `${type} uses the standard header positions with ${ribbon} and ${alignment} alignment`,
        );
      }
    }
    await evaluate(`
      const body = document.querySelector("textarea");
      body.value = "Too much text to fit on this card. ".repeat(50);
      body.dispatchEvent(new Event("input", { bubbles: true }));
    `);
    assert(
      await evaluate(`!${saveButton}.disabled
        && document.querySelector(".status").textContent.includes("Shorten the body content")`),
      "Oversized main content shows a warning and allows PNG export",
    );
    assert(await evaluate("pngMatchesPreview(saveCardPng())"), "The PNG matches the preview with oversized main content");

    await evaluate(`
      setSelect("Body typeface", "Arial");
      setValue(field("Body", "textarea"), "Agyp\\nAgyp");
      setValue(field("Font size (px)"), 42);
      setValue(field("Line height (px)"), 18);
    `);
    assert(
      await evaluate(`!${saveButton}.disabled
        && document.querySelector(".status").textContent.includes("Increase the line height to keep the body text from overlapping")`),
      "Overlapping body text shows a line-height warning and allows PNG export",
    );
    await evaluate('setValue(field("Line height (px)"), 48)');
    assert(await evaluate(fits), "Increasing the line height clears the overlap warning");

    await evaluate('setSelect("Body background", "Custom")');
    await evaluate(`
      new Promise(resolve => {
        const image = document.createElement("canvas");
        image.width = image.height = 100;
        const black = image.getContext("2d");
        black.fillRect(0, 0, image.width, image.height);
        image.toBlob(blob => {
          const upload = new DataTransfer();
          upload.items.add(new File([blob], "black.png", { type: "image/png" }));
          const picker = document.querySelector('input[accept="image/*"]');
          picker.files = upload.files;
          picker.dispatchEvent(new Event("change", { bubbles: true }));
          resolve();
        });
      })
    `);
    await waitFor('Boolean(field("Body text color", "select"))');
    assert(
      await evaluate(`field("Body text color", "select").value === "auto"
        && bodyPixels().every((value, index) => index % 4 === 3 || value === 0)`),
      "Custom image text defaults to Auto and follows the underlying body color",
    );
    await evaluate('setSelect("Body text color", "light")');
    assert(
      await evaluate(`bodyPixels().some((value, index) => index % 4 === 0 && value > 240)
        && ctx.getImageData(2, 220, 1, 1).data[0] === 0`),
      "Light body text is visible on a black custom image without changing the image",
    );
    assert(await evaluate("pngMatchesPreview(saveCardPng())"), "The PNG preserves the chosen contrast on a custom image");
    await evaluate('setSelect("Body text color", "dark")');
    assert(
      await evaluate("bodyPixels().every((value, index) => index % 4 === 3 || value === 0)"),
      "Dark body text switches the ink back to black",
    );

    await evaluate(`
      setSelect("Text size preset", "Autofit");
      setValue(field("Body", "textarea"), "Autofit this body text with some **emphasis**. ".repeat(12));
      window.measuredText = 0;
      const measureText = ctx.measureText;
      ctx.measureText = function(...args) {
        measuredText++;
        return measureText.call(this, ...args);
      };
    `);
    assert(await evaluate("measuredText > 0"), "Autofit measures new body text");
    await evaluate('measuredText = 0; setValue(document.querySelector("input[aria-label=Opacity]"), 70)');
    assert(
      await evaluate("measuredText === 0 && ctx.getImageData(2, 220, 1, 1).data[0] > 0"),
      "Changing image opacity repaints the card without measuring text again",
    );
    await evaluate(`
      setValue(document.querySelector("input[aria-label='Horizontal position']"), 25);
      setValue(document.querySelector("input[aria-label='Vertical position']"), -15);
      setValue(document.querySelector("input[aria-label='Scale']"), 150);
    `);
    await frames();
    await evaluate('[...document.querySelectorAll("button")].find(button => button.textContent.trim() === "Reset image position").click()');
    assert(
      await evaluate(`["Horizontal position", "Vertical position", "Scale", "Opacity"]
        .map(name => Number(document.querySelector('input[aria-label="' + name + '"]').value)).join() === "0,0,100,70"
        && field("Body text color", "select").value === "dark"`),
      "Reset centers the image at its original scale and preserves opacity and text color",
    );
    await evaluate(`
      setSelect("Body background", "Paper");
      setValue(field("Body", "textarea"), Array(16).fill("A short paragraph.").join("\\n\\n"));
    `);
    assert(await evaluate('field("Font size (px)").valueAsNumber === 16'), "Autofit reaches its smallest size for the transition test");
    await evaluate('window.autofitPixels = cardPixels(); setSelect("Text size preset", "Custom")');
    assert(
      await evaluate(`field("Line height (px)").valueAsNumber === 17.6
        && field("Paragraph gap (px)").valueAsNumber < 29
        && cardPixels().every((value, index) => value === autofitPixels[index])`),
      "Switching from Autofit to Custom preserves line height, paragraph spacing, and the rendered pixels",
    );
    await evaluate('setSelect("Text size preset", "Autofit")');
    assert(
      await evaluate(`field("Paragraph gap (px)").valueAsNumber === 29
        && cardPixels().every((value, index) => value === autofitPixels[index])`),
      "Returning to Autofit restores the original gap and rendered pixels",
    );
    await evaluate('setSelect("Text size preset", "Custom")');
    await evaluate('setValue(field("Paragraph gap (px)"), 23); setSelect("Text size preset", "Autofit")');
    assert(await evaluate('field("Paragraph gap (px)").valueAsNumber === 23'), "Returning to Autofit keeps an explicit spacing edit");

    await evaluate('setValue(field("Title"), "W".repeat(90))');
    assert(
      await evaluate(`document.querySelector(".status").textContent.includes("Shorten the title to fit the header at full size")
        && !${saveButton}.disabled`),
      "A squeezed title shows a field-specific warning and still allows PNG export",
    );
    await evaluate('setValue(field("Subtitle"), "W".repeat(90))');
    assert(
      await evaluate('document.querySelector(".status").textContent.includes("Shorten the title and subtitle")'),
      "A squeezed title and subtitle are both reported",
    );
    await evaluate('setValue(field("Title"), "Short title")');
    assert(
      await evaluate('document.querySelector(".status").textContent.includes("Shorten the subtitle to fit the header at full size")'),
      "Shortening the title leaves the subtitle warning",
    );
    await evaluate('setValue(field("Subtitle"), "Short subtitle")');
    assert(
      await evaluate('!document.querySelector(".status").textContent.includes("fit the header at full size")'),
      "Shortening the subtitle clears the header warning",
    );

    await viewport(390, 844);
    await evaluate("scrollTo({ top: innerHeight / 2 + 10, behavior: 'instant' })");
    await waitFor("Boolean(document.querySelector('button[aria-label=\"Back to top\"]'))");
    await evaluate("document.querySelector('button[aria-label=\"Back to top\"]').click()");
    await waitFor("scrollY === 0 && !document.querySelector('button[aria-label=\"Back to top\"]')");
    assert(await evaluate("scrollY === 0"), "Back to top returns mobile editors to the preview");
  },
);

await runBrowser(
  { name: "reference-card-image-lifecycle", diagnostics: "document.body.innerText" },
  async ({ base, send, evaluate, waitFor, viewport, settle, assert }) => {
    await viewport(1280);
    await send("Page.navigate", { url: new URL("/kdm/reference-card/", base).href });
    await waitFor(`${saveButton}?.disabled === false`);
    await evaluate(`
      ${controls}
      window.decoded = new Map();
      window.pendingImages = new Map();
      const createBitmap = window.createImageBitmap.bind(window);
      window.createImageBitmap = (source, ...args) => source instanceof File
        ? new Promise((resolve, reject) => {
            pendingImages.set(source.name, () => createBitmap(source, ...args).then(bitmap => {
              decoded.set(source.name, bitmap);
              resolve(bitmap);
            }, reject));
          })
        : createBitmap(source, ...args);
      window.uploadImage = async name => {
        const source = document.createElement("canvas");
        source.width = source.height = 10;
        const blob = await new Promise(resolve => source.toBlob(resolve));
        const transfer = new DataTransfer();
        transfer.items.add(new File([blob], name, { type: blob.type }));
        const picker = document.querySelector('input[accept="image/*"]');
        picker.files = transfer.files;
        picker.dispatchEvent(new Event("change", { bubbles: true }));
      };
      setSelect("Body background", "Custom");
    `);
    await evaluate('uploadImage("kept.png")');
    await waitFor('pendingImages.has("kept.png")');
    assert(
      await evaluate('document.querySelector(".upload-status").textContent.includes("Loading background image")'),
      "The image picker reports a pending decode",
    );
    await evaluate('applyTemplate("glass-mask"); chooseTemplateAction("Keep my edits")');
    await evaluate('pendingImages.get("kept.png")()');
    await waitFor('document.querySelector(".image-filename")?.textContent === "kept.png"');
    assert(await evaluate('decoded.get("kept.png").width === 10'), "Keeping edits lets a pending image finish on the new template");

    await settle("dialog");
    await evaluate('[...document.querySelectorAll("button")].find(button => button.textContent.trim() === "Adjust background").click()');
    const pointer = await evaluate<{ x: number; y: number }>(`(() => {
      const { left, top, width, height } = document.querySelector("canvas").getBoundingClientRect();
      return { x: left + width / 2, y: top + height / 2 };
    })()`);
    const moved = { x: pointer.x + 45, y: pointer.y + 25 };
    await send("Input.dispatchMouseEvent", { type: "mousePressed", ...pointer, button: "left", buttons: 1, clickCount: 1 });
    await send("Input.dispatchMouseEvent", { type: "mouseMoved", ...moved, button: "left", buttons: 1 });
    await send("Input.dispatchMouseEvent", { type: "mouseReleased", ...moved, button: "left", clickCount: 1 });
    await send("Input.dispatchMouseEvent", { type: "mouseWheel", ...moved, deltaX: 0, deltaY: -100 });
    assert(
      await evaluate(`["Horizontal position", "Vertical position", "Scale"]
        .every(name => Number(document.querySelector('input[aria-label="' + name + '"]').value) > (name === "Scale" ? 100 : 0))`),
      "Dragging and wheel zoom update the image controls",
    );

    await evaluate('uploadImage("replaced.png")');
    await waitFor('pendingImages.has("replaced.png")');
    await evaluate('applyTemplate("analyze"); chooseTemplateAction("Replace all fields")');
    await evaluate('pendingImages.get("replaced.png")()');
    await waitFor('decoded.get("replaced.png")?.width === 0');
    assert(
      await evaluate('decoded.get("kept.png").width === 0 && !document.querySelector(".image-filename")'),
      "Replacing the card closes its bitmap and disposes of an upload that finishes afterward",
    );

    await evaluate('setSelect("Body background", "Custom")');
    await evaluate('uploadImage("leaving.png")');
    await waitFor('pendingImages.has("leaving.png")');
    await evaluate(`
      const link = document.createElement("a");
      link.href = "/";
      document.body.append(link);
      link.click();
    `);
    await waitFor('location.pathname === "/" && !document.querySelector("main canvas")');
    await evaluate('pendingImages.get("leaving.png")()');
    await waitFor('decoded.get("leaving.png")?.width === 0');
    assert(await evaluate('decoded.get("leaving.png").width === 0'), "Leaving the editor disposes of an upload that finishes afterward");
  },
);

await runBrowser(
  { name: "reference-card-draft", diagnostics: "document.body.innerText" },
  async ({ base, send, evaluate, waitFor, viewport, frames, settle, saveScreenshot, assert, activate, activateMenuButton, menuButton }) => {
    await viewport(1280);
    await send("Page.navigate", { url: new URL("/kdm/reference-card/", base).href });
    await waitFor(`${saveButton}?.disabled === false`);
    await evaluate(`
      ${controls}
      applyTemplate("glass-mask");
      setValue(field("Title"), "My saved Glass Mask");
      setSelect("Body background", "Custom");
    `);
    await evaluate(`
      (async () => {
        const source = document.createElement("canvas");
        source.width = source.height = 10;
        source.getContext("2d").fillRect(0, 0, 10, 10);
        const blob = await new Promise(resolve => source.toBlob(resolve));
        const transfer = new DataTransfer();
        transfer.items.add(new File([blob], "local.png", { type: blob.type }));
        const picker = document.querySelector('input[accept="image/*"]');
        picker.files = transfer.files;
        picker.dispatchEvent(new Event("change", { bubbles: true }));
      })()
    `);
    await waitFor('document.querySelector(".image-filename")?.textContent === "local.png"');
    await evaluate("setValue(document.querySelector('input[aria-label=\"Opacity\"]'), 68)");
    await waitFor('window.dispatchEvent(new Event("beforeunload", { cancelable: true }))');
    await evaluate("window.beforeDraftReload = true");
    await send("Page.reload");
    await waitFor(`!window.beforeDraftReload && ${saveButton}?.disabled === false`);
    await evaluate(controls);
    await waitFor('document.querySelector(".image-filename")?.textContent === "local.png"');
    assert(
      await evaluate(`field("Title").value === "My saved Glass Mask" && ${template}.value === "glass-mask"
        && document.querySelector(".image-filename")?.textContent === "local.png"
        && document.querySelector('input[aria-label="Opacity"]').value === "68"`),
      "Autosave restores edited text, the selected template, and the local image placement after reload",
    );
    await evaluate('applyTemplate("analyze")');
    assert(await evaluate(`Boolean(${dialog})`), "Restored drafts still prompt before replacing edits");
    await evaluate('chooseTemplateAction("Cancel")');

    const failDecode = await send("Page.addScriptToEvaluateOnNewDocument", {
      source: `
        window.failSavedImage = true;
        const createBitmap = window.createImageBitmap.bind(window);
        window.createImageBitmap = (source, ...args) => window.failSavedImage && source instanceof Blob && source.size < 1024
          ? Promise.reject(new Error("Test image decode failure")) : createBitmap(source, ...args);
      `,
    });
    await evaluate("window.beforeDraftReload = true");
    await send("Page.reload");
    await waitFor(`!window.beforeDraftReload && ${saveButton}?.disabled === false`);
    await waitFor("Boolean(document.querySelector('button[aria-label=\"Retry background image\"]'))");
    await evaluate(controls);
    assert(
      await evaluate(`field("Title").value === "My saved Glass Mask" && !document.querySelector(".image-filename")`),
      "An image decode failure leaves the saved card editable",
    );
    await evaluate('setValue(field("Title"), "Edited with missing image")');
    await waitFor('window.dispatchEvent(new Event("beforeunload", { cancelable: true }))');
    await evaluate("window.beforeDraftReload = true");
    await send("Page.reload");
    await waitFor(`!window.beforeDraftReload && ${saveButton}?.disabled === false`);
    await waitFor("Boolean(document.querySelector('button[aria-label=\"Retry background image\"]'))");
    await evaluate(controls);
    assert(await evaluate('field("Title").value === "Edited with missing image"'), "Autosave remains active after a failed image decode");
    await evaluate(`
      window.failSavedImage = false;
      document.querySelector('button[aria-label="Retry background image"]').click();
    `);
    await waitFor('document.querySelector(".image-filename")?.textContent === "local.png"');
    assert(
      await evaluate('document.querySelector(\'input[aria-label="Opacity"]\').value === "68"'),
      "Retry restores the original image and placement after edits and reload",
    );
    await send("Page.removeScriptToEvaluateOnNewDocument", { identifier: failDecode.identifier });
    await waitFor('window.dispatchEvent(new Event("beforeunload", { cancelable: true }))');

    await evaluate(`new Promise((resolve, reject) => {
      const request = indexedDB.open("guidepost");
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const transaction = db.transaction("referenceCardDrafts", "readwrite");
        const table = transaction.objectStore("referenceCardDrafts");
        const read = table.get("current");
        read.onsuccess = () => {
          const saved = read.result;
          saved.revision = "newer-tab";
          saved.draft.card.title = "Newer tab draft";
          table.put(saved, "current");
        };
        transaction.oncomplete = () => { db.close(); resolve(); };
        transaction.onabort = () => { db.close(); reject(transaction.error); };
      };
    })`);
    await evaluate('setValue(field("Title"), "Stale tab edits")');
    const conflictMessage = "Another tab saved a newer draft. Export your edits from the menu before reloading.";
    await waitFor(`document.querySelector(".status").textContent.includes(${JSON.stringify(conflictMessage)})`);
    assert(
      await evaluate('!document.querySelector(".status button")'),
      "A stale draft shows a message in the preview without a transfer button",
    );
    await activate("Open menu");
    await activateMenuButton("Notification log");
    assert(
      await evaluate(
        `[...document.querySelectorAll("dialog[open] li p")].some(message => message.textContent === ${JSON.stringify(conflictMessage)})`,
      ),
      "The notification log records the same draft conflict",
    );
    await evaluate('document.querySelector("dialog[open] h2 button").click()');
    await waitFor(`Boolean(${menuButton("Export card")})`);
    const file = await evaluate<string>(`new Promise(resolve => {
      const click = HTMLAnchorElement.prototype.click;
      HTMLAnchorElement.prototype.click = function() {
        if (!this.download.endsWith(".json")) return click.call(this);
        HTMLAnchorElement.prototype.click = click;
        resolve(fetch(this.href).then(response => response.text()));
      };
      (${menuButton("Export card")}).click();
    })`);
    assert(Boolean(file), "The stale tab can download its editable card");

    await activate("Close menu");
    await evaluate("window.beforeDraftReload = true");
    await send("Page.reload");
    await waitFor(`!window.beforeDraftReload && ${saveButton}?.disabled === false`);
    await evaluate(controls);
    assert(await evaluate('field("Title").value === "Newer tab draft"'), "The stale tab does not replace the newer saved draft");
    await activate("Open menu");
    await waitFor(`${menuButton("Export card")} && !${menuButton("Export card")}.disabled`);
    await evaluate(`
      const transfer = new DataTransfer();
      transfer.items.add(new File([${JSON.stringify(file)}], "recovered-card.json", { type: "application/json" }));
      const picker = document.querySelector('input[accept=".json,application/json"]');
      picker.click = () => {
        picker.files = transfer.files;
        picker.dispatchEvent(new Event("change", { bubbles: true }));
      };
    `);
    await activateMenuButton("Import card");
    await waitFor(`${dialog}?.textContent.includes("Open card file?")`);
    await evaluate('chooseTemplateAction("Open card")');
    await waitFor('document.querySelector(".image-filename")?.textContent === "local.png"');
    assert(
      await evaluate(`field("Title").value === "Stale tab edits" && document.querySelector('input[aria-label="Opacity"]').value === "68"`),
      "Opening the downloaded card restores the stale tab title and original image settings",
    );

    await waitFor('window.dispatchEvent(new Event("beforeunload", { cancelable: true }))');
    const failRead = await send("Page.addScriptToEvaluateOnNewDocument", {
      source: `
        const read = IDBObjectStore.prototype.get;
        let failed = false;
        IDBObjectStore.prototype.get = function(key) {
          if (this.name === "referenceCardDrafts" && !failed) {
            failed = true;
            throw new Error("Test draft read failure");
          }
          return read.call(this, key);
        };
      `,
    });
    await evaluate("window.beforeDraftReload = true");
    await send("Page.reload");
    await waitFor(`!window.beforeDraftReload && ${saveButton}?.disabled === false`);
    await waitFor('document.querySelector(".status button")?.textContent.trim() === "Retry loading"');
    await evaluate(controls);
    await evaluate('setValue(field("Title"), "Unsaved while storage unavailable")');
    await evaluate('document.querySelector(".status button").click()');
    await waitFor(`${dialog}?.textContent.includes("Load saved draft?")`);
    await evaluate('chooseTemplateAction("Load saved draft")');
    await waitFor('field("Title").value === "Stale tab edits"');
    assert(
      await evaluate('!document.querySelector(".status button")'),
      "A transient draft load failure can be retried after confirming replacement of unsaved edits",
    );
    await send("Page.removeScriptToEvaluateOnNewDocument", { identifier: failRead.identifier });

    await viewport(320, 844);
    await evaluate(`new Promise((resolve, reject) => {
      const request = indexedDB.open("guidepost");
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const transaction = db.transaction("referenceCardDrafts", "readwrite");
        transaction.objectStore("referenceCardDrafts").put({ version: 1, revision: "corrupt", draft: null }, "current");
        transaction.oncomplete = () => { db.close(); resolve(); };
        transaction.onabort = () => { db.close(); reject(transaction.error); };
      };
    })`);
    await evaluate("window.beforeDraftReload = true");
    await send("Page.reload");
    await waitFor(`!window.beforeDraftReload && ${saveButton}?.disabled === false`);
    await waitFor('document.querySelector(".status button")?.textContent.trim() === "Reset card draft"');
    await frames();
    const formPosition = 'document.querySelector(".controls").getBoundingClientRect().top + scrollY';
    const formTop = await evaluate<number>(formPosition);
    await saveScreenshot("draft-reset-mobile.png");
    await evaluate(controls);
    await evaluate('setValue(field("Title"), "Keep the fallback card")');
    await evaluate('document.querySelector(".status button").click()');
    await waitFor(`${dialog}?.textContent.includes("Reset card draft?")`);
    await settle("dialog[open]");
    await saveScreenshot("draft-reset-confirmation-mobile.png");
    await evaluate('chooseTemplateAction("Reset card draft")');
    await waitFor(`${saveButton}?.disabled === false && !document.querySelector(".status button")`);
    assert(
      (await evaluate<number>(formPosition)) === formTop,
      "Clearing the draft reset message keeps the form in place on a narrow screen",
    );
    await waitFor('window.dispatchEvent(new Event("beforeunload", { cancelable: true }))');
    await evaluate("window.beforeDraftReload = true");
    await send("Page.reload");
    await waitFor(`!window.beforeDraftReload && ${saveButton}?.disabled === false`);
    await evaluate(controls);
    assert(
      await evaluate('field("Title").value === "Keep the fallback card"'),
      "Resetting the unreadable draft resumes autosave for the current card",
    );
  },
);
