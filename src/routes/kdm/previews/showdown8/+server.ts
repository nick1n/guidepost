import { showdownPreview } from "../showdown-preview.ts";

export const prerender = true;
export const trailingSlash = "always";

export function GET() {
  return showdownPreview("Sigil");
}
