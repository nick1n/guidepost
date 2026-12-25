import { KD_ICONS } from "#lib/constants.ts";
import { template, title, dialog, saveButton, fits, controls, canvasSetup } from "./support/reference-card.mts";
import { runBrowser } from "./support/harness.mts";

await runBrowser(
  { name: "reference-card-templates", diagnostics: "document.body.innerText" },
  async ({ base, send, evaluate, waitFor, viewport, key, frames, settle, saveScreenshot, assert }) => {
    await viewport(1280);
    await send("Page.addScriptToEvaluateOnNewDocument", { source: "performance.setResourceTimingBufferSize(2000)" });
    await send("Page.navigate", { url: new URL("/kdm/edit/", base).href });
    await waitFor(`${saveButton}?.disabled === false`);
    await evaluate(controls);
    assert(
      await evaluate(`${title}.value === "Analyze"
        && document.querySelector("textarea").value.includes("reveal the top :deck-ai: card")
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
        const visibleControls = [...controls].filter(control => control.checkVisibility());
        const fits = visibleControls.every(control => control.getBoundingClientRect().height >= minimum);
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
    assert(await evaluate(`${template}.value === "a" && ${title}.value === "Analyze"`), "The first down arrow selects Analyze");
    await key("ArrowDown", "ArrowDown", 40);
    assert(
      await evaluate(`${template}.value === "m" && ${title}.value === "Clothed & Satiated"`),
      "The second down arrow advances to Clothed & Satiated",
    );
    await key("ArrowDown", "ArrowDown", 40);
    assert(await evaluate(`${template}.value === "b"`), "The third down arrow advances to Blank (Woe Kusarigama)");
    await key("ArrowDown", "ArrowDown", 40);
    assert(
      await evaluate(`${template}.value === "c" && ${title}.value === "Dragon Slayer"`),
      "The fourth down arrow advances to Dragon Slayer",
    );
    await waitFor(`${saveButton}?.disabled === false`);
    await key("ArrowUp", "ArrowUp", 38);
    assert(await evaluate(`${template}.value === "b"`), "Up arrow returns to Blank (Woe Kusarigama)");
    await key("ArrowUp", "ArrowUp", 38);
    assert(await evaluate(`${template}.value === "m"`), "Up arrow returns to Clothed & Satiated");
    await key("ArrowUp", "ArrowUp", 38);
    assert(await evaluate(`${template}.value === "a" && ${title}.value === "Analyze"`), "Up arrow returns to Analyze");

    await evaluate('applyTemplate("s")');
    const melodyContent = await evaluate<string>('field("Body", "textarea").value');
    assert(
      await evaluate(`field("Footer", "textarea").value === "- At the start of each round -" && ${fits}`),
      "Devil’s Melody includes its timing footer and fits the card",
    );

    await evaluate('applyTemplate("f")');
    const templateBackground = await evaluate<string>('field("Body background", "select").value');
    await evaluate('setSelect("Body background", "Black")');
    assert(await evaluate(`${template}.selectedIndex === 0`), "Changing the body background resets the template picker");
    await evaluate(`setSelect("Body background", ${JSON.stringify(templateBackground)})`);
    assert(await evaluate(`${template}.value === "f"`), "Restoring the template background selects the matching template");
    await evaluate(`setValue(${title}, "My title")`);
    assert(
      await evaluate(`${template}.selectedIndex === 0 && ${title}.value === "My title"`),
      "Editing the title resets the template picker",
    );
    await evaluate('applyTemplate("s")');
    assert(await evaluate(`Boolean(${dialog}) && ${title}.value === "My title"`), "Selecting a template with edits opens confirmation");
    await saveScreenshot("confirmation.png");
    await key("Escape");
    assert(
      await evaluate(
        `!${dialog} && ${template}.selectedIndex === 0 && ${title}.value === "My title" && document.activeElement === ${template}`,
      ),
      "Escape cancels and returns focus to the picker with its first option selected",
    );
    await settle(".workspace dialog");
    await evaluate('applyTemplate("s"); chooseTemplateAction("Keep my edits")');
    assert(
      await evaluate(
        `${template}.selectedIndex === 0 && ${title}.value === "My title" && document.querySelector("textarea").value === ${JSON.stringify(melodyContent)}`,
      ),
      "Keeping edits applies the newly selected template to untouched fields",
    );
    await settle(".workspace dialog");
    await evaluate('applyTemplate("a"); chooseTemplateAction("Replace all fields")');
    assert(
      await evaluate(`${template}.value === "a" && ${title}.value === "Analyze"`),
      "Replacing all fields applies the selected template",
    );
    await settle(".workspace dialog");
    for (const side of [
      {
        id: "r",
        subtitle: "(During Survivors' Turn)",
        bodyStart: "If you were in the middle of your attack",
        footerStart: "Discard and stand",
      },
      {
        id: "n",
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

    await evaluate('applyTemplate("t")');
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

    await evaluate('applyTemplate("j")');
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
      applyTemplate("f");
      setSelect("Card type", "Strain");
      applyTemplate("a");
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
    await settle(".workspace dialog");
    await evaluate('applyTemplate("c"); chooseTemplateAction("Replace all fields")');
    await frames();
    assert(
      await evaluate(`${template}.value === "c" && ${title}.value === "Dragon Slayer"
        && ${template}.selectedOptions[0].text === "Crafting recipe (Dragon Slayer)"
        && field("Body typeface", "select").value === "Amplitude"
        && field("Subtitle", "textarea").value === ":require:  Paint required"
        && field("Body", "textarea").value === "3x organ\\n5x iron"
        && field("Body background", "select").value === "Beacon Shield"
        && ${fits}`),
      "The crafting recipe template loads editable text and fits the card",
    );
    const artwork = `Array.from(document.querySelector("canvas").getContext("2d").getImageData(490, 510, 16, 16).data)`;
    const coreCrest = await evaluate<number[]>(artwork);
    assert(
      coreCrest.some((value, index) => index % 4 === 0 && value > 10),
      "The default recipe paints the Core 1.5 crest",
    );
    assert(
      await evaluate(
        `(() => {
          const select = field("Body background", "select");
          const counts = { Core: 9, EOD1: 12, EOD2: 6, GCE: 7, COD: 4, Vignettes: 3 };
          return Object.entries(counts).every(([label, count]) => select.querySelector('optgroup[label="' + label + '"]').children.length === count)
            && select.querySelector('optgroup[label="GCE"] option[value="Seed Pattern"]')?.text === "Seed Pattern"
            && !select.querySelector('option[value="Settlement"], option[value="Catarium"]');
        })()`,
      ),
      "The background picker groups all 41 backgrounds by release and includes Seed Pattern in GCE",
    );
    await evaluate('setSelect("Body background", "Seed Pattern")');
    await frames();
    const seedPattern = await evaluate<number[]>(artwork);
    assert(
      seedPattern.some((value, index) => index % 4 === 0 && value > 10) && seedPattern.some((value, index) => value !== coreCrest[index]),
      "Seed Pattern paints its own artwork",
    );
    await evaluate('setSelect("Body background", "Screaming Nukealope")');
    await frames();
    const vignetteCrest = await evaluate<number[]>(artwork);
    assert(
      vignetteCrest.some((value, index) => value !== coreCrest[index]),
      "Selecting a recipe background paints its own artwork",
    );
    await evaluate('setSelect("Body background", "Black")');
    await frames();
    assert(
      (await evaluate<number[]>(artwork)).every((value, index) => index % 4 === 3 || value === 0),
      "Black is a solid background",
    );
    await evaluate('setSelect("Body background", "Beacon Shield")');
    await viewport(1280);
    await frames();
    await saveScreenshot("crafting-recipe-desktop.png");
    await viewport(390, 844);
    await frames();
    await saveScreenshot("crafting-recipe-mobile.png");
    await evaluate(canvasSetup);
    await evaluate(`
      window.subtitleBadges = [];
      const arc = ctx.arc;
      ctx.arc = function (...args) {
        subtitleBadges.push(this.fillStyle);
        return arc.apply(this, args);
      };
      setValue(field("Subtitle", "textarea"), ":require: :activation: Blacksmith");
    `);
    await frames();
    assert(
      await evaluate(`headerLines.some(line => line.text === ${JSON.stringify(KD_ICONS.require)})
        && headerLines.some(line => line.text === " Blacksmith")
        && headerLines.some(line => line.text === ${JSON.stringify(KD_ICONS.activation)})
        && field("Subtitle", "textarea").value === ":require: :activation: Blacksmith"
        && subtitleBadges.length >= 2
        && subtitleBadges.every(color => color === "#000000")`),
      "The recipe subtitle paints black circles behind both icons and keeps the editable Markdown",
    );
    assert(
      await evaluate('pngMatchesPreview(saveCardPng(), cardPixels(), "Require - Dragon Slayer.png")'),
      "The recipe PNG matches the preview including the subtitle badges and the Core 1.5 crest",
    );
    await viewport(1280);
    for (const example of [
      {
        title: "Bone Blade",
        subtitle: ":lantern: Bone Smith",
        body: "1x bone",
        type: "Generic",
        background: "Beacon Shield",
        band: [61, 61, 61],
      },
      {
        title: "Cat Eye Circlet",
        subtitle: ":lantern: Catarium",
        body: "1x eye of cat",
        type: "Generic",
        background: "White Lion",
        band: [61, 61, 61],
      },
      {
        title: "Oxidized Beacon Shield",
        subtitle: ":require: Oxidation required",
        body: "1x beacon shield\n2x iron\n1x hide",
        type: "Other",
        background: "Beacon Shield",
        band: [210, 181, 43],
      },
    ]) {
      await evaluate(`(() => {
        const example = ${JSON.stringify(example)};
        setSelect("Card type", example.type);
        setSelect("Body background", example.background);
        setValue(field("Title"), example.title);
        setValue(field("Subtitle", "textarea"), example.subtitle);
        setValue(field("Body", "textarea"), example.body);
      })()`);
      await frames();
      assert(
        await evaluate(`${fits}
          && Array.from(ctx.getImageData(10, 145, 1, 1).data).slice(0, 3).join() === "${example.band.join()}"
          && Array.from(ctx.getImageData(10, 173, 1, 1).data).slice(0, 3).join() === "${example.band.join()}"
          && Array.from(ctx.getImageData(10, 174, 1, 1).data).slice(0, 3).join() !== "${example.band.join()}"`),
        `${example.title} fits with the selected subtitle band and a borderless transition to the body`,
      );
      const centers = await evaluate<number[]>(`(() => {
          function inkCenter(x, width, darkInk = false) {
            const { data } = ctx.getImageData(x, 127, width, 46);
            const rows = Array.from({ length: 46 }, (_, row) => row).filter(row => {
              for (let offset = row * width * 4; offset < (row + 1) * width * 4; offset += 4) {
                if (darkInk ? data[offset] < 80 : data[offset] > 200 && data[offset + 1] > 200 && data[offset + 2] > 200) return true;
              }
              return false;
            });
            return (rows[0] + rows.at(-1)) / 2 + 127;
          }
          const left = field("Bleed margin (px)").valueAsNumber + 26;
          return [inkCenter(left, 35), inkCenter(left + 45, 400, ${example.type === "Other"})];
        })()`);
      assert(
        centers.every((center) => Math.abs(center - 150.5) <= 1.5),
        `${example.title} centers the icon and subtitle ink in the band (${centers.join(", ")})`,
      );
      await saveScreenshot(`${example.title.toLowerCase().replaceAll(" ", "-")}.png`);
    }

    assert(
      await evaluate(
        `Array.from(${template}.options).filter(option => option.text.startsWith("Armor Set (")).map(option => option.value).join() === "m"`,
      ),
      "Clothed & Satiated is the only Armor Set template",
    );
    await evaluate('setSelect("Card type", "Armor Set")');
    assert(await evaluate('field("Armor bonus", "textarea").value === ""'), "Switching card types leaves an unset armor bonus empty");
    await evaluate('applyTemplate("m"); chooseTemplateAction("Replace all fields")');
    await frames();
    assert(
      await evaluate(`${title}.value === "Clothed & Satiated"
        && field("Card type", "select").value === "Armor Set"
        && field("Ribbon banner", "select").value === "Clothed & Satiated"
        && field("Body background", "select").value === "Armor set"
        && field("Armor bonus", "textarea").value === "+1\\n:hit-head: *:hit-arms:* :hit-body: :hit-waist: *:hit-legs:*"
        && field("Body", "textarea").value === ""
        && field("Footer", "textarea").value === "" && ${fits}`),
      "Clothed & Satiated loads its portrait, patterned background, and +1 bonus with blank rules and footer",
    );
    assert(
      await evaluate(`new URL(document.querySelector('main header input[aria-label="Share link"]').value).hash
        === "#m/+/+///%2B1%0A:hit-head:+*:hit-arms:*+:hit-body:+:hit-waist:+*:hit-legs:*/"`),
      "Clothed & Satiated shares default header text with plus markers and its dimmed armor bonus as text",
    );
    assert(
      await evaluate(`headerLines[0].text === "Hybrid Armor Set" && headerLines[1].text === "Clothed & Satiated"
        && headerLines[1].y < headerLines[0].y`),
      "The Armor Set paints the title over the subtitle with the title on the higher line",
    );
    assert(
      await evaluate(`ctx.getImageData(668, 209, 1, 1).data[0] < 225
        && ctx.getImageData(333, 210, 1, 1).data[0] > 240
        && ctx.getImageData(22, 671, 1, 1).data[0] < 225`),
      "The Armor Set filigree reaches both edges of the light background",
    );
    assert(
      await evaluate(`(() => {
        const locations = [207, 261, 315, 369, 423].map(x => {
          const pixels = ctx.getImageData(x, 425, 43, 43).data;
          return pixels.reduce((min, value, index) => index % 4 === 0 ? Math.min(min, value) : min, 255);
        });
        const [red, green] = ctx.getImageData(120, 20, 1, 1).data;
        return red > green + 4 && locations.every((ink, index) => index === 1 || index === 4 ? ink > 140 && ink < 205 : ink < 60);
      })()`),
      "Clothed & Satiated keeps its dimmed Arms and Legs",
    );
    assert(
      await evaluate('pngMatchesPreview(saveCardPng(), cardPixels(), "Armor Set - Clothed & Satiated.png")'),
      "The portrait, texture, shield, and location icons export to PNG",
    );
    await saveScreenshot("clothed-satiated.png");
    await viewport(390, 844);
    await frames();
    await saveScreenshot("clothed-satiated-mobile.png");
    await viewport(1280);
    await evaluate('setSelect("Body background", "Armor set (white)")');
    await frames();
    assert(
      await evaluate(`ctx.getImageData(336, 485, 1, 1).data.every(channel => channel === 255)
        && ctx.getImageData(0, 209, 1, 1).data[0] < 245
        && ctx.getImageData(22, 671, 1, 1).data[0] < 245`),
      "The white Armor Set texture has a pure white field and filigree at both edges",
    );
    assert(await evaluate("pngMatchesPreview(saveCardPng())"), "The white Armor Set background exports with the card");
    await evaluate('setSelect("Body background", "Black")');
    await frames();
    const shieldEdges = await evaluate<number[]>(
      `[[305, 293], [398, 373], [280, 415], [289, 294], [380, 294], [336, 414]].map(([x, y]) => ctx.getImageData(x, y, 1, 1).data[0])`,
    );
    assert(
      shieldEdges.slice(0, 3).every((ink) => ink === 0) && shieldEdges.slice(3).every((ink) => ink > 30),
      `The shield keeps its leaf tips and lower rim without straight edge artifacts on black (${shieldEdges.join(", ")})`,
    );
    const shieldSideTips = await evaluate<number[]>(
      `[[272, 329], [272, 341], [272, 363], [399, 329], [399, 341], [399, 363]].map(([x, y]) => ctx.getImageData(x, y, 1, 1).data[0])`,
    );
    assert(
      shieldSideTips.every((ink) => ink > 8),
      `The shield restores the three clipped tips on both sides (${shieldSideTips.join(", ")})`,
    );
    assert(await evaluate("pngMatchesPreview(saveCardPng())"), "The cleaned shield edge exports with the card");
    await evaluate('setSelect("Body background", "Armor set")');
    await frames();
    assert(
      await evaluate(`field("Ribbon banner", "select").querySelector('optgroup[label="Armor sets"]').children.length === 35
        && field("Ribbon banner", "select").querySelector('option[value="White Lion Armor (male)"]') !== null
        && field("Ribbon banner", "select").querySelector('option[value="White Lion Armor (male, CE)"]') === null
        && !performance.getEntriesByType("resource").some(entry => entry.name.endsWith("/armor-banners.png"))`),
      "The banner picker includes 35 armor portraits, omits the CE variant, and loads the added artwork on demand",
    );
    await evaluate('window.clothedPortrait = ctx.getImageData(84, 0, 81, 205).data; setSelect("Ribbon banner", "Rolling Armor")');
    await waitFor('performance.getEntriesByType("resource").some(entry => entry.name.endsWith("/armor-banners.png"))');
    await waitFor(`${saveButton}?.disabled === false`);
    await frames();
    assert(
      await evaluate("ctx.getImageData(84, 0, 81, 205).data.some((value, index) => value !== clothedPortrait[index])"),
      "Rolling Armor draws its portrait from the on-demand sheet",
    );
    await evaluate(`window.rollingPortrait = ctx.getImageData(84, 0, 81, 205).data;
      setSelect("Ribbon banner", "Silk Armor (male)")`);
    await frames();
    const distinctBanner = await evaluate(`ctx.getImageData(84, 0, 81, 205).data.some((value, index) => value !== rollingPortrait[index])`);
    assert(distinctBanner, "Silk Armor (male) draws its distinct portrait from the same sheet");
    const bannerRequests = await evaluate<number>(
      `performance.getEntriesByType("resource").filter(entry => entry.name.endsWith("/armor-banners.png")).length`,
    );
    assert(bannerRequests === 1, `Switching armor banners reuses the downloaded sheet (${bannerRequests} requests)`);
    assert(await evaluate("pngMatchesPreview(saveCardPng())"), "The selected armor banner exports with the card");
    await evaluate('setSelect("Ribbon banner", "Clothed & Satiated")');
    await evaluate(`
      setValue(field("Armor bonus", "textarea"), "+1");
      setValue(field("Body", "textarea"), "Whenever you are attacked, after hit locations are rolled, you may change 1 hit location dice to the result of your choice.");
      setValue(field("Footer", "textarea"), "- When You are Attacked -");
      setSelect("Text size preset", "Autofit");
    `);
    await frames();
    const footerGap = await evaluate<number>(`(() => {
      const width = 542;
      const height = 194;
      const pixels = ctx.getImageData(65, 348, width, height).data;
      for (let row = height - 1; row >= 0; row--) {
        for (let column = 0; column < width; column++) {
          if (pixels[(row * width + column) * 4] < 80) return height - row - 1;
        }
      }
      return height;
    })()`);
    assert(footerGap >= 8 && footerGap < 32 && (await evaluate(fits)), `The Armor Set fits the rules with ${footerGap}px above the footer`);
    await saveScreenshot("armor-set-autofit.png");
    await evaluate('window.armorAutofitPixels = cardPixels(); setSelect("Text size preset", "Custom")');
    await frames();
    assert(
      await evaluate("cardPixels().every((value, index) => value === armorAutofitPixels[index])"),
      "Switching Armor Set Autofit to Custom preserves the fitted text and its position",
    );
    await evaluate(`
      setSelect("Text size preset", "Medium");
      setValue(field("Armor bonus", "textarea"), "+3\\n:hit-body:");
      setValue(field("Header border"), "#777777");
    `);
    await frames();
    assert(
      await evaluate(`field("Card type", "select").value === "Armor Set"
        && field("Footer", "textarea").value === "- When You are Attacked -" && ${fits}`),
      "Editing the value and header keeps the independent timing footer",
    );
    await evaluate(`
      window.armorValuePixels = () => ctx.getImageData(311, 246, 50, 53).data;
      window.lightBodyValue = armorValuePixels();
    `);
    assert(
      await evaluate(`(() => {
        let black = 0;
        let white = 0;
        for (let i = 0; i < lightBodyValue.length; i += 4) {
          const [r, g, b] = lightBodyValue.subarray(i, i + 3);
          if (r === 0 && g === 0 && b === 0) black++;
          if (r === 255 && g === 255 && b === 255) white++;
        }
        return black > 1000 && white > 100;
      })()`),
      "The armor value is white on a solid black shield center",
    );
    await evaluate('field("Invert body").click()');
    await frames();
    assert(
      await evaluate('field("Invert body").checked && armorValuePixels().every((value, index) => value === lightBodyValue[index])'),
      "Inverting the body preserves the shield's white value and black center",
    );

    await evaluate('applyTemplate("b"); chooseTemplateAction("Replace all fields")');
    await frames();
    assert(
      await evaluate(`${template}.selectedOptions[0].text === "Blank (Woe Kusarigama)"
        && !${title}.value && !field("Subtitle").value && !field("Footer", "textarea").value
        && field("Text alignment", "select").value === "pretty"
        && field("Body typeface", "select").value === "Nimbus"
        && field("Text size preset", "select").value === "Autofit"
        && field("Body", "textarea").value.split("\\n").length === 11
        && field("Body", "textarea").value.includes("**Deadly 1**")
        && field("Body", "textarea").value.includes("**flinch token**") && ${fits}`),
      "Blank (Woe Kusarigama) opens with Nimbus, Autofit, Pretty alignment, and editable rules",
    );
    await evaluate(`window.blankInkBounds = (startY = 0) => {
      const pixels = cardPixels();
      let top = 672, bottom = -1;
      for (let y = startY; y < 672; y++) {
        const start = y * 672 * 4;
        const hasInk = pixels.subarray(start, start + 672 * 4).some((value, index) => index % 4 === 0 && value <= 96);
        if (hasInk) {
          top = Math.min(top, y);
          bottom = y;
        }
      }
      return [top, bottom];
    }`);
    const blankInk = await evaluate<number[]>("blankInkBounds()");
    assert(
      blankInk[0] >= 60 && blankInk[1] < 612 && blankInk[1] - blankInk[0] > 300 && Math.abs((blankInk[0] + blankInk[1]) / 2 - 336) <= 2,
      `Blank fits its rules in the center of the safe area (ink bounds ${blankInk.join(", ")})`,
    );
    assert(await evaluate("pngMatchesPreview(saveCardPng())"), "Blank exports without a header or footer");
    const plainSize = await evaluate<number>('field("Font size (px)").valueAsNumber');
    await evaluate('field("Outline body text").click()');
    await frames();
    const outlinedSize = await evaluate<number>('field("Font size (px)").valueAsNumber');
    assert(
      plainSize === outlinedSize,
      `Outline keeps Blank's autofit font size (${plainSize}px with outline off, ${outlinedSize}px with outline on)`,
    );
    await evaluate('field("Outline body text").click()');
    await frames();
    await evaluate(`window.blankPixels = cardPixels(); setValue(${title}, "A title")`);
    await frames();
    assert(await evaluate("ctx.getImageData(0, 0, 1, 1).data[0] < 255"), "A title alone restores the Blank card header");
    const [titledTop, titledBottom] = await evaluate<number[]>("blankInkBounds(209)");
    assert(
      titledBottom > 542 && titledBottom < 612 && Math.abs((titledTop + titledBottom) / 2 - (209 + 612) / 2) <= 2,
      `With a title and no footer, Blank centers the rules down to the bleed (ink bounds ${titledTop}, ${titledBottom})`,
    );
    await evaluate(`(() => {
      const section = field("Body background", "select").closest("details");
      if (!section.open) section.querySelector("summary").click();
    })()`);
    assert(
      await evaluate(`field("Reserve footer space").closest("details") === field("Body background", "select").closest("details")
        && !field("Reserve footer space").checked`),
      "Reserve footer space starts unchecked in Body appearance",
    );
    await evaluate('field("Reserve footer space").click()');
    await frames();
    const [reservedTop, reservedBottom] = await evaluate<number[]>("blankInkBounds(209)");
    assert(
      reservedBottom < 542 &&
        Math.abs((reservedTop + reservedBottom) / 2 - (209 + 542) / 2) <= 2 &&
        (await evaluate("ctx.getImageData(0, 600, 1, 1).data.every(channel => channel === 255)")),
      `Reserving space fits the rules above the hidden footer (ink bounds ${reservedTop}, ${reservedBottom})`,
    );
    await evaluate('field("Reserve footer space").click()');
    await evaluate(`setValue(${title}, ""); setValue(field("Subtitle"), "A subtitle")`);
    await frames();
    assert(await evaluate("ctx.getImageData(0, 0, 1, 1).data[0] < 255"), "A subtitle alone restores the Blank card header");
    await evaluate('setValue(field("Subtitle"), "  ")');
    await frames();
    assert(
      await evaluate("cardPixels().every((value, index) => value === blankPixels[index])"),
      "Clearing both header fields restores Blank",
    );
  },
);
