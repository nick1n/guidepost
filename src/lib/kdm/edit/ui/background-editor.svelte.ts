import { Effect, Fiber } from "effect";
import type { Actions } from "#lib/app/actions.ts";
import { decodeBackgroundImage } from "../card-assets";
import { cardSize, type Card } from "../card-model";

const imageControls = [
  { field: "x", label: "Horizontal position", min: -100, max: 100 },
  { field: "y", label: "Vertical position", min: -100, max: 100 },
  { field: "scale", label: "Scale", min: 10, max: 300 },
  { field: "opacity", label: "Opacity", min: 0, max: 100 },
] as const;
const [horizontalPosition, verticalPosition, imageScale] = imageControls;
const imagePositionDefaults = { x: 0, y: 0, scale: 100 };

export function createBackgroundEditor(
  getCard: () => Pick<Card, "background" | "backgroundImage">,
  getBackgroundHeight: () => number | undefined,
  actions: Actions,
  onReplace: () => void,
) {
  let adjusting = $state(false);
  let uploadRequest = $state<symbol>();
  let imageUpload: Fiber.Fiber<unknown, unknown> | undefined;
  let drag:
    | {
        pointerId: number;
        clientX: number;
        clientY: number;
        x: number;
        y: number;
        bitmap: ImageBitmap;
        canvas: HTMLCanvasElement;
        pending?: { clientX: number; clientY: number };
      }
    | undefined;
  let dragFrame: number | undefined;
  const canAdjustBackground = () => getCard().background === "Custom" && !!getCard().backgroundImage && adjusting;

  function cancelDrag() {
    if (dragFrame !== undefined) cancelAnimationFrame(dragFrame);
    dragFrame = undefined;
    drag = undefined;
  }

  function cancelImageUpload() {
    uploadRequest = undefined;
    if (imageUpload) Effect.runFork(Fiber.interrupt(imageUpload));
    imageUpload = undefined;
  }

  function remove() {
    cancelImageUpload();
    adjusting = false;
    cancelDrag();
    const card = getCard();
    card.backgroundImage?.bitmap.close();
    card.backgroundImage = undefined;
  }

  function reset() {
    const image = getCard().backgroundImage;
    if (!image) return;
    cancelDrag();
    getCard().backgroundImage = { ...image, ...imagePositionDefaults };
  }

  function clampImageControl(value: number, { min, max }: { min: number; max: number }) {
    return Math.max(min, Math.min(max, Math.round(value)));
  }

  function setImageControl(field: (typeof imageControls)[number]["field"], value: number) {
    const card = getCard();
    if (card.backgroundImage) card.backgroundImage = { ...card.backgroundImage, [field]: value };
  }

  function onpointerdown(event: PointerEvent & { currentTarget: HTMLCanvasElement }) {
    const image = getCard().backgroundImage;
    if (!canAdjustBackground() || !image || !event.isPrimary || event.button !== 0) return;
    const { pointerId, clientX, clientY, currentTarget: canvas } = event;
    cancelDrag();
    drag = { pointerId, clientX, clientY, x: image.x, y: image.y, bitmap: image.bitmap, canvas };
    canvas.setPointerCapture(pointerId);
  }

  function applyDragPosition() {
    if (!drag?.pending) return;
    const { clientX, clientY } = drag.pending;
    drag.pending = undefined;
    const card = getCard();
    const image = card.backgroundImage;
    if (!canAdjustBackground() || image?.bitmap !== drag.bitmap) return;
    const { width, height } = drag.canvas.getBoundingClientRect();
    if (!width || !height) return;
    const backgroundHeight = getBackgroundHeight() ?? cardSize;
    const x = clampImageControl(drag.x + ((clientX - drag.clientX) / width) * 100, horizontalPosition);
    const y = clampImageControl(drag.y + ((clientY - drag.clientY) / height) * (cardSize / backgroundHeight) * 100, verticalPosition);
    if (x !== image.x || y !== image.y) card.backgroundImage = { ...image, x, y };
  }

  function onpointermove({ pointerId, clientX, clientY }: PointerEvent) {
    if (!drag || pointerId !== drag.pointerId) return;
    drag.pending = { clientX, clientY };
    dragFrame ??= requestAnimationFrame(() => {
      dragFrame = undefined;
      applyDragPosition();
    });
  }

  function onlostpointercapture(event: PointerEvent) {
    if (event.pointerId !== drag?.pointerId) return;
    // Preserve the last move when capture ends before the next frame.
    applyDragPosition();
    cancelDrag();
  }

  function zoomBackground(event: WheelEvent) {
    const image = getCard().backgroundImage;
    if (!canAdjustBackground() || !image || event.ctrlKey || !event.deltaY) return;
    event.preventDefault();
    const step = event.deltaMode === WheelEvent.DOM_DELTA_PIXEL ? Math.max(1, Math.min(10, Math.abs(event.deltaY) / 20)) : 5;
    const scale = clampImageControl(image.scale - Math.sign(event.deltaY) * step, imageScale);
    if (scale !== image.scale) setImageControl("scale", scale);
  }

  function upload(event: Event & { currentTarget: HTMLInputElement }) {
    const file = event.currentTarget.files?.[0];
    if (!file) return;
    event.currentTarget.value = "";
    cancelImageUpload();
    const request = Symbol();
    uploadRequest = request;
    imageUpload = actions.run(
      decodeBackgroundImage(file).pipe(
        Effect.tap((bitmap) =>
          Effect.sync(() => {
            const card = getCard();
            const previous = card.backgroundImage;
            cancelDrag();
            previous?.bitmap.close();
            card.backgroundImage = { ...imagePositionDefaults, opacity: 100, ...previous, bitmap, source: file, name: file.name };
            onReplace();
          }),
        ),
        Effect.ensuring(
          Effect.sync(() => {
            if (uploadRequest === request) uploadRequest = undefined;
          }),
        ),
      ),
    );
  }

  return {
    controls: imageControls,
    get uploading() {
      return uploadRequest !== undefined;
    },
    get image() {
      return getCard().backgroundImage;
    },
    get adjusting() {
      return adjusting;
    },
    set adjusting(value: boolean) {
      adjusting = value;
      if (!value) cancelDrag();
    },
    get canAdjust() {
      return canAdjustBackground();
    },
    remove,
    reset,
    setImageControl,
    upload,
    onpointerdown,
    onpointermove,
    onlostpointercapture,
    zoomBackground,
  };
}
