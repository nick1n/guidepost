import demo from "#static/kdm/lantern/index.html?raw";

export const prerender = true;
export const trailingSlash = "always";

export function GET() {
  return new Response(demo, { headers: { "Content-Type": "text/html; charset=utf-8" } });
}
