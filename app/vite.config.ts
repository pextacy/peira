import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  base: "./", // works in any folder of a static host, because routes live after the #
  plugins: [react()],
  build: { chunkSizeWarningLimit: 800 }, // the Stellar SDK is one chunk of about 730 kB, 150 kB compressed
  // deployments/ and examples/scenes.json are read from the repo, one level above the app.
  server: { fs: { allow: [fileURLToPath(new URL("..", import.meta.url))] } },
});
