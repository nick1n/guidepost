import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { relative, join } from "node:path";
import { isOfflineAsset, offlinePages } from "./src/service-worker/cache-policy.ts";
import adapter from "@sveltejs/adapter-static";
import UnoCSS from "@unocss/svelte-scoped/vite";
import { vitePreprocess } from "@sveltejs/vite-plugin-svelte";
import { sveltekit } from "@sveltejs/kit/vite";
import { defineConfig } from "vitest/config";
import { schemaTypes } from "./scripts/schema-types.ts";

const base = (process.env.BASE_PATH ?? "") as "" | `/${string}`;

export default defineConfig({
  environments: {
    client: {
      build: {
        rolldownOptions: {
          output: {
            codeSplitting: {
              groups: [
                // Kit must set the page payload before layout dependencies read the version and base path.
                { name: "bootstrap", test: /runtime[\\/]client[\\/]payload\.js$|vite[\\/]preload-helper/ },
                { name: "layout", test: /src[\\/]routes[\\/]\+layout\.svelte$/ },
              ],
            },
          },
        },
      },
    },
  },
  test: {
    environment: "node",
    setupFiles: ["./test/setup.mts"],
    projects: [
      {
        extends: true,
        test: {
          name: "client",
          include: ["test/client/**/*.test.{ts,mts}"],
          // UnoCSS creates virtual styles during Svelte transforms; cached modules cannot recreate those styles.
          fsModuleCache: false,
        },
      },
      { extends: true, test: { name: "scripts", include: ["test/scripts/**/*.test.{ts,mts}"] } },
    ],
  },
  envPrefix: ["PUBLIC_"],
  plugins: [
    {
      name: "offline-card-revisions",
      resolveId(id) {
        if (id === "virtual:offline-card-revisions") return "\0" + id;
      },
      load(id) {
        if (id !== "\0virtual:offline-card-revisions") return;
        const production = this.environment.mode === "build";
        const paths = readdirSync("static", { recursive: true, withFileTypes: true })
          .filter((entry) => entry.isFile())
          .map((entry) => relative("static", join(entry.parentPath, entry.name)).replaceAll("\\", "/"))
          .filter(isOfflineAsset);
        // Development navigations always need Vite. Production pages are prerendered before the worker.
        if (production) paths.push(...offlinePages);
        let bytes = 0;
        const revisions: Record<string, string> = {};
        for (const path of paths) {
          const file = path.endsWith("/") ? `.svelte-kit/output/prerendered/pages/${path}index.html` : "static/" + path;
          let content = readFileSync(file);
          // Match the final JSON emitted by scripts/minify-build-json.mts.
          if (production && path.endsWith(".json")) content = Buffer.from(JSON.stringify(JSON.parse(content.toString("utf8"))));
          bytes += content.byteLength;
          revisions[path] = createHash("sha256").update(content).digest("base64");
        }
        return `export default ${JSON.stringify({ bytes, revisions })};`;
      },
    },
    schemaTypes(),
    UnoCSS(),
    sveltekit({
      preprocess: vitePreprocess(),
      adapter: adapter({ fallback: "404.html" }),
      paths: { base, relative: false },
      prerender: {
        handleHttpError: ({ message, status }) => {
          if (status === 404) return;
          throw new Error(message);
        },
      },
    }),
  ],
});
