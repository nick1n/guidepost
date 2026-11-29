import { template, title, dialog, saveButton, fits, controls } from "./support/reference-card.mts";
import { runBrowser } from "./support/harness.mts";

await runBrowser(
  { name: "reference-card-templates", diagnostics: "document.body.innerText" },
  async ({ base, send, evaluate, waitFor, viewport, key, frames, settle, saveScreenshot, assert }) => {
    await viewport(1280);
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
        const visibleControls = [...controls].filter(control => !control.closest("dialog:not([open])"));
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
    await settle(".workspace dialog");
    await evaluate('applyTemplate("devils-melody"); chooseTemplateAction("Keep my edits")');
    assert(
      await evaluate(
        `${template}.value === "devils-melody" && ${title}.value === "My title" && document.querySelector("textarea").value === ${JSON.stringify(melodyContent)}`,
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
  },
);
