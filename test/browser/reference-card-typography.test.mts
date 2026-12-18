import { saveButton, canvasSetup, fits } from "./support/reference-card.mts";
import { runBrowser } from "./support/harness.mts";

await runBrowser(
  { name: "reference-card-typography", diagnostics: "document.body.innerText" },
  async ({ base, send, evaluate, waitFor, viewport, frames, assert }) => {
    await viewport(1280);
    await send("Page.navigate", { url: new URL("/kdm/edit/", base).href });
    await waitFor(`${saveButton}?.disabled === false`);
    await evaluate(canvasSetup);
    assert(
      await evaluate(`[["Title", "input"], ["Subtitle", "input"], ["Body", "textarea"], ["Footer", "textarea"]]
        .every(([name, tag]) => {
          const control = field(name, tag);
          return getComputedStyle(control).fontWeight === "400"
            && getComputedStyle(control.labels[0].querySelector(".label-text")).fontWeight === "700";
        })`),
      "Editor text uses regular weight under bold field labels",
    );
    assert(
      await evaluate(`(() => {
        const section = field("Body background", "select").closest("details");
        return !section.open && ["Invert body", "Add dividers above and below the content", "Outline body text"]
          .every(name => field(name).closest("details") === section);
      })()`),
      "Body appearance starts collapsed and contains all three body toggles",
    );
    await evaluate(
      'window.appearance = field("Body background", "select").closest("details"); appearance.querySelector("summary").click()',
    );
    await evaluate(`
      const edgeRules = field("Add dividers above and below the content", "input");
      if (edgeRules.checked) edgeRules.click();
      setFooter("");
      setSelect("Ribbon banner", "None");
      setSelect("Text alignment", "left");
      window.bodyPixels = () => ctx.getImageData(0, 209, 672, 333).data;
      setValue(field("Body", "textarea"), "Too much text to fit on this card. ".repeat(50));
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
    await evaluate('if (field("Outline body text").checked) field("Outline body text").click()');
    assert(
      await evaluate(`appearance.open && field("Body color").closest("details") === appearance
        && document.getElementById("background-image-action")?.textContent === "Choose image"`),
      "Choosing Custom exposes the image picker in Body appearance",
    );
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
    await waitFor('document.querySelector(".file-name")?.textContent === "black.png"');
    assert(
      await evaluate('appearance.querySelector("summary .detail").textContent.trim() === "Custom image"'),
      "Uploading an image updates the Body appearance summary",
    );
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
    await evaluate('measuredText = 0; setValue(field("Opacity", "input[type=range]"), 70)');
    assert(
      await evaluate("measuredText === 0 && ctx.getImageData(2, 220, 1, 1).data[0] > 0"),
      "Changing image opacity repaints the card without measuring text again",
    );
    await evaluate(`
      setValue(field("Horizontal position", "input[type=range]"), 25);
      setValue(field("Vertical position", "input[type=range]"), -15);
      setValue(field("Scale", "input[type=range]"), 150);
    `);
    await frames();
    await evaluate('[...document.querySelectorAll("button")].find(button => button.textContent.trim() === "Reset image").click()');
    assert(
      await evaluate(`["Horizontal position", "Vertical position", "Scale", "Opacity"]
        .map(name => Number(field(name, "input[type=range]").value)).join() === "0,0,100,70"
        && field("Body text color", "select").value === "dark"`),
      "Reset centers the image at its original scale and preserves opacity and text color",
    );
    await evaluate('[...document.querySelectorAll("button")].find(button => button.textContent.trim() === "Remove image").click()');
    assert(
      await evaluate(`document.getElementById("background-image-action")?.textContent === "Choose image"
        && document.querySelector('input[accept="image/*"]')
        && !field("Horizontal position", "input[type=range]")`),
      "Removing an image keeps the picker and hides the image sliders",
    );
    await evaluate('setValue(field("Body color"), "#000000")');
    assert(
      await evaluate("bodyPixels().every((value, index) => index % 4 === 3 || value === 0)"),
      "Dark text stays dark on a solid black custom background after image removal",
    );
    await evaluate(`
      setSelect("Body background", "Paper");
      setValue(field("Body", "textarea"), Array(16).fill("A short paragraph.").join("\\n\\n"));
    `);
    assert(await evaluate('field("Font size (px)").valueAsNumber === 16'), "Autofit reaches its smallest size for the transition test");
    await evaluate('setValue(field("Font size (px)"), 17)');
    assert(
      await evaluate(`field("Paragraph gap (px)").valueAsNumber === 29
        && field("Font size (px)").valueAsNumber === 17
        && field("Line height (px)").valueAsNumber === 17.6`),
      "Editing the fitted font size keeps the configured paragraph gap and fitted line height",
    );
    await evaluate('setSelect("Text size preset", "Autofit")');
    await frames();
    await evaluate('window.autofitPixels = cardPixels(); setSelect("Text size preset", "Custom")');
    assert(
      await evaluate(`field("Line height (px)").valueAsNumber === 17.6
        && field("Paragraph gap (px)").valueAsNumber < 29
        && field("Paragraph gap (px)").value.split(".").at(-1).length <= 4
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
  },
);
