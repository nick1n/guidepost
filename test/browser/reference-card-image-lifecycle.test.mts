import { template, title, dialog, saveButton, controls } from "./support/reference-card.mts";
import { runBrowser } from "./support/harness.mts";

await runBrowser(
  { name: "reference-card-image-lifecycle", diagnostics: "document.body.innerText" },
  async ({ base, send, evaluate, waitFor, viewport, settle, frames, assert }) => {
    await viewport(1280);
    await send("Page.navigate", { url: new URL("/kdm/edit/", base).href });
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
      window.uploadImage = async (name, drop = false) => {
        const source = document.createElement("canvas");
        source.width = source.height = 10;
        const blob = await new Promise(resolve => source.toBlob(resolve));
        const transfer = new DataTransfer();
        transfer.items.add(new File([blob], name, { type: blob.type }));
        if (drop) {
          const button = document.getElementById("background-image-action").closest("button");
          const drag = type => button.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: transfer }));
          const accepted = !drag("dragover");
          await new Promise(requestAnimationFrame);
          const highlighted = button.classList.contains("file-picker-dragging");
          return !drag("drop") && accepted && highlighted;
        }
        const picker = document.querySelector('input[accept="image/*"]');
        picker.files = transfer.files;
        picker.dispatchEvent(new Event("change", { bubbles: true }));
      };
      setSelect("Body background", "Custom");
    `);
    assert(await evaluate('uploadImage("kept.png", true)'), "Dropping a file on the picker uses the image upload path");
    await waitFor('pendingImages.has("kept.png")');
    assert(
      await evaluate('document.querySelector(".file-status").textContent.includes("Loading background image")'),
      "The image picker reports a pending decode",
    );
    await evaluate('applyTemplate("glass-mask"); chooseTemplateAction("Keep my edits")');
    await evaluate('pendingImages.get("kept.png")()');
    await waitFor('document.querySelector(".file-name")?.textContent === "kept.png"');
    assert(await evaluate('decoded.get("kept.png").width === 10'), "Keeping edits lets a pending image finish on the new template");

    await settle(".workspace dialog");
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
        .every(name => Number(field(name, "input[type=range]").value) > (name === "Scale" ? 100 : 0))`),
      "Dragging and wheel zoom update the image controls",
    );

    const dragWasQueued = await evaluate(`(() => {
      const canvas = document.querySelector("canvas");
      const bounds = canvas.getBoundingClientRect.bind(canvas);
      const capture = canvas.setPointerCapture;
      const { left, top, width } = bounds();
      const horizontal = field("Horizontal position", "input[type=range]");
      const startX = Number(horizontal.value);
      let boundsReads = 0;
      canvas.getBoundingClientRect = () => {
        boundsReads++;
        return bounds();
      };
      canvas.setPointerCapture = () => {};
      const dispatchDrag = (type, fraction = 0) => canvas.dispatchEvent(new PointerEvent(type, {
        bubbles: true, pointerId: 42, isPrimary: true, clientX: left + width * fraction, clientY: top,
      }));
      dispatchDrag("pointerdown");
      for (const fraction of [0.1, 0.2, 0.3]) dispatchDrag("pointermove", fraction);
      canvas.setPointerCapture = capture;
      window.dragProbe = {
        appliedLatest: () => boundsReads === 1 && Number(horizontal.value) === startX + 30,
        cleanup: () => {
          dispatchDrag("lostpointercapture");
          delete canvas.getBoundingClientRect;
        },
      };
      return boundsReads === 0;
    })()`);
    assert(dragWasQueued, "A burst of drag moves waits for the next frame");
    await frames();
    assert(await evaluate("dragProbe.appliedLatest()"), "One frame applies the latest drag position");
    await evaluate("dragProbe.cleanup()");

    await evaluate('uploadImage("replaced.png")');
    await waitFor('pendingImages.has("replaced.png")');
    await evaluate('applyTemplate("analyze"); chooseTemplateAction("Replace all fields")');
    await evaluate('pendingImages.get("replaced.png")()');
    await waitFor('decoded.get("replaced.png")?.width === 0');
    assert(
      await evaluate('decoded.get("kept.png").width === 0 && !document.querySelector(".file-name")'),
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
