import { strToU8 } from "fflate";
import type { Document, Element } from "@xmldom/xmldom";
import { elements, spreadsheetNamespace } from "./xml.ts";

const namespace = "http://schemas.microsoft.com/office/spreadsheetml/2022/featurepropertybag";

// Excel's in-cell controls require both a style extension and the linked feature-property part.
// Boolean cell values alone render as TRUE/FALSE in the template's narrow checkbox columns.
export function checkboxStyles(styles: Document) {
  const formats = elements(styles, "cellXfs")[0];
  const original = elements(formats, "xf");
  const controls = new Map<string, string>();
  return (style = "0") => {
    const existing = controls.get(style);
    if (existing !== undefined) return existing;
    const source = original[Number(style)];
    if (!source) throw new Error(`Missing checkbox cell style ${style}.`);
    const format = source.cloneNode(true) as Element;
    const extensions = styles.createElementNS(spreadsheetNamespace, "extLst");
    const extension = styles.createElementNS(spreadsheetNamespace, "ext");
    extension.setAttribute("uri", "{C7286773-470A-42A8-94C5-96B5CB345126}");
    const complement = styles.createElementNS(namespace, "xfpb:xfComplement");
    complement.setAttribute("i", "0");
    extension.appendChild(complement);
    extensions.appendChild(extension);
    format.appendChild(extensions);
    const checkbox = String(original.length + controls.size);
    formats.appendChild(format);
    controls.set(style, checkbox);
    formats.setAttribute("count", String(original.length + controls.size));
    return checkbox;
  };
}

export function addCheckboxProperties(archive: Record<string, Uint8Array>) {
  const target = "featurePropertyBag/featurePropertyBag.xml";
  archive[`xl/${target}`] = strToU8(
    `<FeaturePropertyBags xmlns="${namespace}"><bag type="Checkbox"/><bag type="XFControls"><bagId k="CellControl">0</bagId></bag><bag type="XFComplement"><bagId k="XFControls">1</bagId></bag><bag type="XFComplements" extRef="XFComplementsMapperExtRef"><a k="MappedFeaturePropertyBags"><bagId>2</bagId></a></bag></FeaturePropertyBags>`,
  );
  return {
    id: "guidepostCheckboxes",
    target,
    type: "http://schemas.microsoft.com/office/2022/11/relationships/FeaturePropertyBag",
    contentType: "application/vnd.ms-excel.featurepropertybag+xml",
  };
}
