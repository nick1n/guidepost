import adapter from "@sveltejs/adapter-static";
import UnoCSS from "@unocss/svelte-scoped/vite";
import { vitePreprocess } from "@sveltejs/vite-plugin-svelte";
import { sveltekit } from "@sveltejs/kit/vite";
import { defineConfig } from "vitest/config";
import { schemaTypes } from "./scripts/schema-types.ts";

const base = (process.env.BASE_PATH ?? "") as "" | `/${string}`;

export default defineConfig({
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
