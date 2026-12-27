import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath, URL } from "node:url";

// Preview harness: renders one real page with real exported rows, no auth.
export default defineConfig({
  root: "preview",
  plugins: [react()],
  resolve: {
    alias: [
      {
        find: "@/lib/hooks",
        replacement: fileURLToPath(new URL("./preview/stub-hooks.ts", import.meta.url)),
      },
      {
        find: "@/lib/channels-api",
        replacement: fileURLToPath(new URL("./preview/stub-api.ts", import.meta.url)),
      },
      { find: "@", replacement: fileURLToPath(new URL("./src", import.meta.url)) },
    ],
  },
  build: {
    outDir: "/home/sandbox/w/pv",
    emptyOutDir: true,
  },
});
