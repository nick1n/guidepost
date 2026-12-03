import { KD_ICONS } from "#lib/constants.ts";
import { recipeArtworkPath } from "#lib/kdm/edit/recipe-backgrounds.ts";
import { template, title, dialog, saveButton, fits, controls, canvasSetup } from "./support/reference-card.mts";
import { runBrowser } from "./support/harness.mts";

await runBrowser(
  { name: "reference-card-templates", diagnostics: "document.body.innerText" },
  async ({ base, send, evaluate, waitFor, viewport, key, frames, settle, saveScreenshot, assert }) => {
    await viewport(1280);
    const recipeRequests = `performance.getEntriesByType("resource").filter(entry => new URL(entry.name).pathname.endsWith('/${recipeArtworkPath}')).length`;
    await send("Page.navigate", { url: new URL("/kdm/edit/", base).href });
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
        const visibleControls = [...controls].filter(control => control.checkVisibility());
        const fits = visibleControls.every(control => control.getBoundingClientRect().height >= minimum);
        root.dataset.density = density;
        return fits;
      })()`),
      "Editor disclosure, checkbox rows, selects, and buttons meet the global density minimum",
    );
    assert((await evaluate(recipeRequests)) === 0, "Opening a standard card skips the recipe background atlas");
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
    assert(
      await evaluate(`${template}.value === "crafting-recipe" && ${title}.value === "Dragon Slayer"`),
      "The second down arrow advances to Dragon Slayer",
    );
    await waitFor(`${saveButton}?.disabled === false`);
    assert((await evaluate(recipeRequests)) === 1, "The first recipe background reuses the atlas warmed by the form");
    await key("ArrowUp", "ArrowUp", 38);
    assert(await evaluate(`${template}.value === "analyze" && ${title}.value === "Analyze"`), "Up arrow returns to Analyze");

    await evaluate('applyTemplate("devils-melody")');
    const melodyContent = await evaluate<string>('field("Body", "textarea").value');
    assert(
      await evaluate(`field("Footer", "textarea").value === "- At the start of each round -" && ${fits}`),
      "Devil’s Melody includes its timing footer and fits the card",
    );

    await evaluate('applyTemplate("glass-mask")');
    const templateBackground = await evaluate<string>('field("Body background", "select").value');
    await evaluate('setSelect("Body background", "Black")');
    assert(await evaluate(`${template}.selectedIndex === 0`), "Changing the body background resets the template picker");
    await evaluate(`setSelect("Body background", ${JSON.stringify(templateBackground)})`);
    assert(await evaluate(`${template}.value === "glass-mask"`), "Restoring the template background selects the matching template");
    await evaluate(`setValue(${title}, "My title")`);
    assert(
      await evaluate(`${template}.selectedIndex === 0 && ${title}.value === "My title"`),
      "Editing the title resets the template picker",
    );
    await evaluate('applyTemplate("devils-melody")');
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
    await evaluate('applyTemplate("devils-melody"); chooseTemplateAction("Keep my edits")');
    assert(
      await evaluate(
        `${template}.selectedIndex === 0 && ${title}.value === "My title" && document.querySelector("textarea").value === ${JSON.stringify(melodyContent)}`,
      ),
      "Keeping edits applies the newly selected template to untouched fields",
    );
    await settle(".workspace dialog");
    await evaluate('applyTemplate("analyze"); chooseTemplateAction("Replace all fields")');
    assert(
      await evaluate(`${template}.value === "analyze" && ${title}.value === "Analyze"`),
      "Replacing all fields applies the selected template",
    );
    await settle(".workspace dialog");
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
    await settle(".workspace dialog");
    await evaluate('applyTemplate("crafting-recipe"); chooseTemplateAction("Replace all fields")');
    await frames();
    assert(
      await evaluate(`${template}.value === "crafting-recipe" && ${title}.value === "Dragon Slayer"
        && ${template}.selectedOptions[0].text === "Crafting recipe (Dragon Slayer)"
        && field("Body typeface", "select").value === "Amplitude"
        && field("Subtitle").value === "[require] Paint required"
        && field("Body", "textarea").value === "3x organ\\n5x iron"
        && field("Body background", "select").value === "beacon-shield"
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
          const counts = { Core: 9, EOD1: 12, EOD2: 6, GCE: 6, COD: 4, Vignettes: 3 };
          return Object.entries(counts).every(([label, count]) => select.querySelector('optgroup[label="' + label + '"]').children.length === count)
            && !select.querySelector('option[value="Settlement"], option[value="Catarium"]');
        })()`,
      ),
      "The background picker groups all 40 crests by release and uses the new keys",
    );
    await evaluate('setSelect("Body background", "screaming-nukealope")');
    await frames();
    assert((await evaluate(recipeRequests)) === 1, "Changing recipe backgrounds reuses the loaded atlas");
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
    await evaluate('setSelect("Body background", "beacon-shield")');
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
      setValue(field("Subtitle"), "[require] [activation] Blacksmith");
    `);
    await frames();
    assert(
      await evaluate(`headerLines.some(line => line.text === ${JSON.stringify(KD_ICONS.require)})
        && headerLines.some(line => line.text === " Blacksmith")
        && headerLines.some(line => line.text === ${JSON.stringify(KD_ICONS.activation)})
        && field("Subtitle").value === "[require] [activation] Blacksmith"
        && subtitleBadges.length >= 2
        && subtitleBadges.every(color => color === "#000000")`),
      "The recipe subtitle paints black circles behind both icons and keeps the editable Markdown",
    );
    assert(
      await evaluate('pngMatchesPreview(saveCardPng(), cardPixels(), "dragon-slayer.png")'),
      "The recipe PNG matches the preview including the subtitle badges and the Core 1.5 crest",
    );
    await viewport(1280);
    for (const example of [
      {
        title: "Bone Blade",
        subtitle: "[lantern] Bone Smith",
        body: "1x bone",
        type: "Generic",
        background: "beacon-shield",
        band: [61, 61, 61],
        border: [43, 43, 43],
      },
      {
        title: "Cat Eye Circlet",
        subtitle: "[lantern] Catarium",
        body: "1x eye of cat",
        type: "Generic",
        background: "white-lion",
        band: [61, 61, 61],
        border: [43, 43, 43],
      },
      {
        title: "Oxidized Beacon Shield",
        subtitle: "[require] Oxidation required",
        body: "1x beacon shield\n2x iron\n1x hide",
        type: "Other",
        background: "beacon-shield",
        band: [43, 71, 163],
        border: [34, 57, 136],
      },
    ]) {
      await evaluate(`(() => {
        const example = ${JSON.stringify(example)};
        setSelect("Card type", example.type);
        setSelect("Body background", example.background);
        setValue(field("Title"), example.title);
        setValue(field("Subtitle"), example.subtitle);
        setValue(field("Body", "textarea"), example.body);
      })()`);
      await frames();
      assert(
        await evaluate(`${fits}
          && Array.from(ctx.getImageData(10, 145, 1, 1).data).slice(0, 3).join() === "${example.band.join()}"
          && Array.from(ctx.getImageData(10, 175, 1, 1).data).slice(0, 3).join() === "${example.border.join()}"`),
        `${example.title} fits with the original subtitle band and border colors`,
      );
      assert(
        await evaluate(`(() => {
          function inkCenter(x, width) {
            const { data } = ctx.getImageData(x, 127, width, 46);
            const rows = Array.from({ length: 46 }, (_, row) => row).filter(row => {
              for (let offset = row * width * 4; offset < (row + 1) * width * 4; offset += 4) {
                if (data[offset] > 200 && data[offset + 1] > 200 && data[offset + 2] > 200) return true;
              }
              return false;
            });
            return (rows[0] + rows.at(-1)) / 2 + 127;
          }
          return Math.abs(inkCenter(90, 35) - 149.5) <= 1.5 && Math.abs(inkCenter(135, 400) - 151.5) <= 1.5;
        })()`),
        `${example.title} centers the icon and places the subtitle ink two pixels lower`,
      );
      await saveScreenshot(`${example.title.toLowerCase().replaceAll(" ", "-")}.png`);
    }
  },
);
