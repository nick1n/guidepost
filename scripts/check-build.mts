import { access, readFile, readdir } from "node:fs/promises";
import { join, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { Parser } from "htmlparser2";

export async function checkBuild(root = "build", base = process.env.BASE_PATH ?? "") {
  const directory = resolve(root);
  for (const required of ["index.html", "404.html", "service-worker.js"]) await access(join(directory, required));
  const pages = (await readdir(directory, { recursive: true })).filter((file) => file.endsWith(".html"));
  const checkedStyles = new Set<string>();
  const checkedGlobalStyles = new Set<string>();
  for (const page of pages) {
    const html = await readFile(join(directory, page), "utf8");
    if (html.includes("%unocss-svelte-scoped.global%")) throw new Error(`Unresolved UnoCSS placeholder in ${page}`);
    const styles: string[] = [];
    let baseHref: string | undefined;
    new Parser({
      onopentag(name, attributes) {
        if (name === "base") baseHref ??= attributes.href;
        if (name === "link" && attributes.rel?.split(/\s+/).includes("stylesheet") && attributes.href) {
          styles.push(attributes.href);
        }
      },
    }).end(html);
    const pageUrl = new URL(`https://build.invalid${base}/${page.replaceAll("\\", "/")}`);
    const baseUrl = baseHref === undefined ? null : URL.parse(baseHref, pageUrl);
    const documentUrl = baseUrl && baseUrl.protocol !== "data:" && baseUrl.protocol !== "javascript:" ? baseUrl : pageUrl;
    let global = false;
    for (const href of styles) {
      const url = new URL(href, documentUrl);
      if (url.origin !== pageUrl.origin) continue;
      if (!url.pathname.startsWith(`${base}/`)) throw new Error(`Stylesheet outside base path in ${page}: ${href}`);
      const file = resolve(directory, decodeURIComponent(url.pathname.slice(base.length + 1)));
      if (relative(directory, file).startsWith("..")) throw new Error(`Stylesheet outside build in ${page}: ${href}`);
      if (!checkedStyles.has(file)) {
        await access(file);
        checkedStyles.add(file);
      }
      if (/\/unocss-svelte-scoped-global\.[^/]+\.css$/.test(url.pathname)) {
        if (!checkedGlobalStyles.has(file)) {
          if (!(await readFile(file, "utf8")).trim()) throw new Error(`Empty global stylesheet: ${href}`);
          checkedGlobalStyles.add(file);
        }
        global = true;
      }
    }
    // Static reference pages have their own styles and do not load the Svelte app.
    const app = page === "index.html" || page === "404.html" || html.includes("/_app/immutable/");
    if (app && !global) throw new Error(`Missing global stylesheet in ${page}`);
  }
  console.log(`Verified ${pages.length} HTML pages, stylesheets, fallback, and service worker.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) await checkBuild();
