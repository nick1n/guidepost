import { KD_ICONS } from "#lib/constants.ts";
import { canvasSetup, fits, saveButton, title } from "./support/reference-card.mts";
import { runBrowser } from "./support/harness.mts";

await runBrowser(
  { name: "reference-card-actions", diagnostics: "document.body.innerText" },
  async ({ base, send, evaluate, waitFor, frames, assert, saveScreenshot, viewport }) => {
    await viewport(1440, 1000);
    await send("Page.navigate", { url: new URL("/kdm/edit/", base).href });
    await waitFor(`${saveButton}?.disabled === false`);
    await evaluate(canvasSetup);
    let actionBaseline: number | undefined;
    for (const [id, name, action] of [
      ["u", "Barber Surgeon", "Trepanning"],
      ["v", "Stone Circle", "Harvest Ritual"],
      ["w", "Organ Grinder", "Augury"],
      ["x", "Petal Spiral", "Trace Petals"],
      ["y", "Pedagogy", "Educate"],
    ]) {
      await evaluate(`applyTemplate("${id}")`);
      await waitFor(`${title}.value === "${name}" && ${saveButton}?.disabled === false`);
      await frames();
      const baseline = await evaluate<number | undefined>(`headerLines.find(line => line.text.trim() === "${action}")?.y`);
      assert(typeof baseline === "number", name + " renders the subtitle action");
      actionBaseline ??= baseline;
      assert(baseline === actionBaseline, name + " aligns the subtitle action with Barber Surgeon");
      if (id === "x" || id === "y") {
        assert(await evaluate('field("Body background", "select").value === "Innovation"'), name + " defaults to the Innovation texture");
        assert(
          await evaluate(`(() => {
            const tag = ctx.getImageData(550, 74, 1, 1).data;
            const letters = ctx.getImageData(260, 130, 100, 40).data;
            return tag.slice(0, 3).join() === "216,198,140" &&
              letters.some((value, i) => i % 4 === 0 && value === 255 && letters[i + 1] === 255 && letters[i + 2] === 255);
          })()`),
          name + " uses a pale gold tag and white action lettering",
        );
      }
      if (id === "v") {
        assert(
          await evaluate(`headerLines.some(line=>line.text === "${KD_ICONS.require}" && line.y > ${baseline})`),
          "Stone Circle shows the requirement icon below the action",
        );
        const subtitle = await evaluate<string>('field("Subtitle", "textarea").value');
        const originalColors = await evaluate<{ endeavor: number[]; requirement: number[] }>(`(() => {
          window.stoneCirclePixels = cardPixels();
          const rowBytes = cardCanvas.width * 4;
          const edgeColor = y => Array.from(stoneCirclePixels.slice(y * rowBytes + (cardCanvas.width - 1) * 4, y * rowBytes + (cardCanvas.width - 1) * 4 + 3));
          return { endeavor: edgeColor(150), requirement: edgeColor(197) };
        })()`);
        const [grayRed, grayGreen, grayBlue] = originalColors.endeavor;
        const [orangeRed, orangeGreen, orangeBlue] = originalColors.requirement;
        assert(grayRed === 70 && grayGreen === 89 && grayBlue === 94, "Stone Circle renders the endeavor band in gray");
        assert(
          await evaluate(`ctx.getImageData(0,150,1,1).data[0] > 70 &&
            ctx.getImageData(0,150,1,1).data.join() === ctx.getImageData(90,150,1,1).data.join()`),
          "Stone Circle extends the highlighted endeavor to the left edge",
        );
        assert(orangeRed > orangeGreen && orangeGreen > orangeBlue, "Stone Circle renders the requirement band in orange");
        await evaluate(`setValue(field("Subtitle", "textarea"), ${JSON.stringify(subtitle.split("\n").reverse().join("\n"))})`);
        await frames();
        assert(
          await evaluate(`(() => {
            const pixels = cardPixels();
            const rowBytes = cardCanvas.width * 4;
            const bandBytes = 47 * rowBytes;
            const first = 127 * rowBytes;
            const second = first + bandBytes;
            return pixels.subarray(first, second).every((value, index) => value === stoneCirclePixels[second + index])
              && pixels.subarray(second, second + bandBytes).every((value, index) => value === stoneCirclePixels[first + index]);
          })()`),
          "Stone Circle moves each complete subtitle band with its line when the order changes",
        );
        await evaluate(`setValue(field("Subtitle", "textarea"), ${JSON.stringify(subtitle)})`);
        await frames();
      }
      await saveScreenshot(id + ".png");
      assert(await evaluate(fits), name + " fits without warnings");
      assert(await evaluate("pngMatchesPreview(saveCardPng())"), name + " exports the preview");
      if (id === "u" || id === "w") {
        await evaluate(`
          window.tablePixels = cardPixels();
          window.tableBody = field("Body", "textarea").value;
          setValue(field("Body", "textarea"), "");
        `);
        await frames();
        assert(
          await evaluate(`(() => {
            const { width, height } = cardCanvas;
            const background = cardPixels();
            return [0, width - 1].every(x => {
              const bands = [];
              for (let y = 209; y < height; y++) {
                const offset = (y * width + x) * 4;
                const delta = tablePixels[offset] - background[offset];
                const clear = [0, 1, 2].every(c => tablePixels[offset + c] === background[offset + c]);
                const band = delta > 40 ? "divider" : clear ? "clear" : "shade";
                if (band !== bands.at(-1)) bands.push(band);
              }
              return bands.join(",") === "${id === "u" ? "clear,shade,divider,clear,divider,shade,divider,clear" : "clear,shade,divider,clear,divider,shade,clear"}";
            });
          })()`),
          name + " shades alternating rows up to the full-width dividers",
        );
        await evaluate('setValue(field("Body", "textarea"), tableBody)');
        await frames();
      }
      if (id === "x") {
        await evaluate(`window.innovationBlue = y => ctx.getImageData(10,y,1,1).data[2];
          window.warmPaper = [innovationBlue(90), innovationBlue(400)];
          setSelect("Body background", "Paper")`);
        await frames();
        assert(
          await evaluate("innovationBlue(90) > warmPaper[0] && innovationBlue(400) > warmPaper[1]"),
          "Switching to Paper removes the warm tint from the title and body",
        );
        await evaluate('setSelect("Body background", "Innovation")');
        await frames();
        await evaluate(`
          window.petalPixels = cardPixels();
          window.petalBody = field("Body", "textarea").value;
          setValue(field("Body", "textarea"), "");
        `);
        await frames();
        const table = await evaluate<{ fullWidthDividers: boolean; shadedUpToDividers: boolean }>(`(() => {
          const { width, height } = cardCanvas;
          const paper = cardPixels();
          const isDivider = (x, y) => {
            const offset = (y * width + x) * 4;
            return petalPixels[offset] === 183 && petalPixels[offset + 1] === 170 && petalPixels[offset + 2] === 134;
          };
          const dividers = [];
          for (let y = 209; y < height; y++) {
            if (isDivider(64, y) && !isDivider(64, y - 1)) dividers.push(y);
          }
          const [first, second] = dividers;
          const shade = (x, y) => {
            const offset = (y * width + x) * 4;
            return petalPixels[offset] - paper[offset];
          };
          return {
            fullWidthDividers: dividers.length === 2 && dividers.every(y =>
              Array.from({ length: width }, (_, x) => isDivider(x, y) && isDivider(x, y + 1)).every(Boolean)
            ),
            shadedUpToDividers: dividers.length === 2 && [0, width - 1].every(x =>
              shade(x, first - 1) > 3 && shade(x, first + 2) === 0 &&
              shade(x, second - 1) === 0 && shade(x, second + 2) > 3
            ),
          };
        })()`);
        assert(table.fullWidthDividers, "Petal Spiral draws both dividers across the card");
        assert(table.shadedUpToDividers, "Petal Spiral shades alternating rows to both card edges with no gap at the dividers");
        await evaluate('setValue(field("Body", "textarea"), petalBody)');
        await frames();
      }
    }
    const choices = "==:endeavor: :endeavor:== Educate\n---or---\n==:endeavor:== Test";
    await evaluate(
      `window.separatorPaper = ctx.getImageData(10,190,1,1).data.join(); setValue(field("Subtitle","textarea"), ${JSON.stringify(choices)})`,
    );
    await frames();
    assert(
      await evaluate(`headerLines.some(line => line.text === "or") &&
        ctx.getImageData(10,190,1,1).data.join() === separatorPaper &&
        ctx.getImageData(10,150,1,1).data.join() === ctx.getImageData(10,230,1,1).data.join()`),
      "A standalone or separates two highlighted choices on matching action bands",
    );
    await saveScreenshot("alternatives.png");
    assert(await evaluate("pngMatchesPreview(saveCardPng())"), "PNG export preserves the alternative separator");
    await evaluate(
      `setSelect("Body background", "White"); setValue(field("Subtitle", "textarea"), ${JSON.stringify(choices.replace("---or---", "--- and then ---"))})`,
    );
    await frames();
    assert(
      await evaluate(`headerLines.some(line => line.text === " and then ") &&
        ctx.getImageData(10,190,1,1).data.slice(0,3).join() === "255,255,255"`),
      "A custom separator label uses the selected white background",
    );
    await evaluate(`window.originalRules = field("Body","textarea").value;
      window.originalFill = ctx.fillText;
      window.rulePositions = {};
      ctx.fillText = function(text,x,y,...args) {
        if (text === "    or " || text === "testing this") rulePositions[text] = x;
        originalFill.call(this,text,x,y,...args);
      };
      setValue(field("Subtitle","textarea"), ${JSON.stringify(choices.replace("---or---", "---    or ---"))});
      setValue(field("Body","textarea"), "Before\\n---testing this---\\nAfter")`);
    await frames();
    assert(
      await evaluate(
        `[...document.querySelectorAll(".visually-hidden .labeled-rule")].some(el => el.textContent.trim() === "testing this")`,
      ),
      "The accessible card preview renders labeled body rules",
    );
    assert(
      await evaluate('rulePositions["    or "] < 250 && rulePositions["testing this"] < 250'),
      "Left aligns both labels with spaces intact",
    );
    await evaluate('setSelect("Ribbon banner", "Flower Knight")');
    await frames();
    assert(
      await evaluate('rulePositions["    or "] === 336 && rulePositions["testing this"] < 250'),
      "A ribbon centers the subtitle divider while the body stays left aligned",
    );
    await evaluate('setSelect("Text alignment", "center")');
    await frames();
    assert(
      await evaluate('rulePositions["    or "] === 336 && rulePositions["testing this"] === 336'),
      "Centered labels ignore the ribbon offset",
    );
    await saveScreenshot("labeled-rules.png");
    assert(await evaluate("pngMatchesPreview(saveCardPng())"), "PNG export preserves labeled body rules");
    await evaluate(
      'ctx.fillText = originalFill; setSelect("Ribbon banner", "None"); setSelect("Text alignment", "left"); setValue(field("Body","textarea"), originalRules)',
    );
    await evaluate('setValue(field("Subtitle","textarea"),":endeavor: :endeavor: :endeavor: Educate")');
    await frames();
    assert(
      await evaluate(`headerLines.filter(line => line.text === "${KD_ICONS.endeavor}").length === 3`),
      "Changing the cost repaints the endeavor symbols",
    );
    assert(
      await evaluate(
        '!field("Header border") && field("Card type","select").closest("details").querySelectorAll("input[type=color]").length === 3',
      ),
      "Action headers have three colors and no border",
    );
    await evaluate(`
      window.bandColor = y => ctx.getImageData(cardCanvas.width - 1,y,1,1).data.slice(0,3).join();
      setSelect("Body background", "White");
      setValue(field("Tag and cost"), "#123456");
      setValue(field("Header subtitle"), "#234567");
      setValue(field("Header requirements"), "#345678");
      setValue(field("Subtitle","textarea"), ":require: Dance\\n==:endeavor:== Educate");
    `);
    await frames();
    assert(
      await evaluate('bandColor(90)==="255,255,255" && bandColor(150)==="52,86,120" && bandColor(220)==="35,69,103"'),
      "Innovation titles share the body background and the rows keep their own colors",
    );
    assert(
      await evaluate('ctx.getImageData(0,220,1,1).data.slice(0,3).join() === "18,52,86"'),
      "A highlighted endeavor on the second row reaches the left edge with the custom accent color",
    );
    await evaluate('setValue(field("Subtitle","textarea"), " ==Educate==\\n==:endeavor:== ")');
    await frames();
    assert(
      await evaluate(`ctx.getImageData(0,150,1,1).data.slice(0,3).join() === "35,69,103" &&
        ctx.getImageData(0,200,1,1).data.slice(0,3).join() === "18,52,86" &&
        bandColor(150) === "18,52,86" && bandColor(200) === "35,69,103"`),
      "A leading or trailing space stops the highlight at that edge only",
    );
    await evaluate('setValue(field("Subtitle","textarea"), "==Educate==\\nTest ==now== please")');
    await frames();
    assert(
      await evaluate(`ctx.getImageData(0,150,1,1).data.slice(0,3).join() === "18,52,86" &&
        ctx.getImageData(0,200,1,1).data.slice(0,3).join() === "35,69,103" &&
        bandColor(150) === "18,52,86" && bandColor(200) === "35,69,103"`),
      "A fully highlighted row reaches both edges while an inline highlight reaches neither",
    );
    await evaluate('setValue(field("Subtitle","textarea"), ":require: Dance\\n==:endeavor:== Educate")');
    await frames();
    assert(await evaluate('ctx.getImageData(550,74,1,1).data.slice(0,3).join()==="18,52,86"'), "The tag uses the accent color");
    assert(await evaluate('ctx.getImageData(90,200,1,1).data.slice(0,3).join()==="18,52,86"'), "The cost uses the same accent color");
    await evaluate('setValue(field("Subtitle","textarea"), "Other action")');
    await frames();
    assert(await evaluate('bandColor(173)==="35,69,103"'), "Plain subtitle lines use the subtitle color");
    assert(await evaluate("pngMatchesPreview(saveCardPng())"), "PNG export includes custom colors");
    await evaluate('setValue(field("Innovation tag"), "Music"); setSelect("Card type", "Armor Set")');
    await frames();
    assert(await evaluate('field("Armor bonus", "textarea").value === "Music"'), "Armor bonus reuses the action tag value");
    await evaluate('setValue(field("Armor bonus", "textarea"), "+2"); setSelect("Card type", "Settlement Location Action")');
    await frames();
    assert(await evaluate('field("Tag").value === "+2"'), "The action tag reflects edits to the armor bonus");
    await evaluate(`setValue(field("Body", "textarea"), ${JSON.stringify("| First | Row |\n| Second | Row |\n| Third | Row |")});`);
    for (const [type, background, textColor] of [
      ["Ability", "Custom", "light"],
      ["Ability", "Custom", "dark"],
      ["Ability", "White"],
      ["Ability", "Black"],
      ["Innovation Action", "Paper"],
      ["Require", "White"],
      ["Armor Set", "White"],
    ]) {
      await evaluate(`setSelect("Card type", "${type}")`);
      await evaluate(`setSelect("Body background", "${background}")`);
      await frames();
      if (textColor) {
        await evaluate(`setValue(field("Body color"), "#808080"); setSelect("Body text color", "${textColor}")`);
        await frames();
      }
      await evaluate(
        'window.sampleTablePixels = cardPixels(); window.sampleTableBody = field("Body", "textarea").value; setValue(field("Body", "textarea"), "Plain text")',
      );
      await frames();
      assert(
        await evaluate(`(() => {
          const { width, height } = cardCanvas;
          const plain = cardPixels();
          return [0, width - 1].every(x => {
            const runs = [];
            for (let y = 0; y < height; y++) {
              const offset = (y * width + x) * 4;
              const delta = sampleTablePixels[offset] - plain[offset];
              const shaded = [0, 1, 2].some(c => Math.abs(sampleTablePixels[offset+c] - plain[offset+c]) > 3);
              if (shaded && "${textColor}" === "light" && delta > 0) continue;
              if (shaded && "${textColor}" === "dark" && delta < 0) continue;
              if (runs.at(-1)?.shaded === shaded) runs.at(-1).length++;
              else runs.push({ shaded, length: 1 });
            }
            return runs.filter(run => run.length > 8).map(run => run.shaded).join() === "false,true,false,true,false";
          });
        })()`),
        background + " " + type + " cards shade alternating table rows at both edges for " + (textColor ?? "auto") + " text",
      );
      await evaluate('setValue(field("Body", "textarea"), sampleTableBody)');
      await frames();
    }
  },
);
