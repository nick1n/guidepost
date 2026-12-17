export const template = 'document.querySelector("select:has(option[value=a])")';
export const title = "document.querySelector('input[maxlength=\"90\"]')";
export const dialog = 'document.querySelector("dialog[open]")';
export const saveButton = 'document.querySelector("main header .save-button")';
export const fits = '!document.querySelector(".status").textContent.trim()';

export const controls = `
  window.field = (name, tag = "input") => {
    const label = [...document.querySelectorAll("label")].find(label => label.textContent.trim() === name
      || label.querySelector(":scope > .label-text")?.textContent.trim() === name
      || [...label.childNodes].some(node => node.nodeType === Node.TEXT_NODE && node.textContent.trim() === name));
    return label?.control?.matches(tag) ? label.control : label?.querySelector(tag);
  };
  window.setValue = (element, value, event = "input") => {
    element.value = value;
    element.dispatchEvent(new Event(event, { bubbles: true }));
  };
  window.setSelect = (name, value) => setValue(field(name, "select"), value, "change");
  window.applyTemplate = id => setValue(${template}, id, "change");
  window.chooseTemplateAction = name => [...${dialog}.querySelectorAll("button")]
    .find(button => button.textContent.trim() === name).click();
`;

export const canvasSetup = `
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
    else if (this.font.includes("Card Silverado Medium")) {
      const width = Math.min(this.measureText(text).width, args[0] ?? Infinity);
      const transform = this.getTransform();
      const left = this.textAlign === "center" ? x - width / 2 : x;
      footerLines.push({ text, x: transform.a * left + transform.e, y, width: width * transform.a });
    }
    fillText.call(this, text, x, y, ...args);
  };
  window.footerTop = () => {
    const edge = ctx.getImageData(0, 209, 1, 463).data;
    return 209 + edge.findIndex((value, index) => index % 4 === 0 && value < 120) / 4;
  };
  window.bottomEdge = () => ctx.getImageData(0, 671, 672, 1).data;
`;
