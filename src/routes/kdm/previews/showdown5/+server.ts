import demo from "#static/kdm/lantern/index.html?raw";
import { standalonePreview } from "../showdown-preview.ts";

export const prerender = true;
export const trailingSlash = "always";

export function GET() {
  return standalonePreview(demo);
}
