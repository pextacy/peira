import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// The picture that a shared link shows needs a full address, so it is added only when SITE_URL is given.
const site = process.env.SITE_URL?.replace(/\/*$/, "/");

export default defineConfig({
  base: "./", // works in any folder of a static host, because routes live after the #
  plugins: [
    react(),
    {
      name: "shared-link",
      transformIndexHtml: () =>
        site
          ? [
              { tag: "meta", attrs: { property: "og:url", content: site }, injectTo: "head" as const },
              { tag: "meta", attrs: { property: "og:image", content: `${site}preview.png` }, injectTo: "head" as const },
            ]
          : [],
    },
    {
      name: "font-license", // it has to go with every copy of the font
      generateBundle() {
        const source = readFileSync(new URL("src/ui/fonts/LICENSE", import.meta.url), "utf8");
        this.emitFile({ type: "asset", fileName: "commissioner-license.txt", source });
      },
    },
  ],
  build: {
    chunkSizeWarningLimit: 800, // the Stellar SDK is one chunk of about 730 kB, 150 kB compressed
    license: { fileName: "licenses.md" }, // of the libraries in the bundle
  },
  // deployments/ and examples/scenes.json are read from the repo, one level above the app.
  server: { fs: { allow: [fileURLToPath(new URL("..", import.meta.url))] } },
});
