import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath, URL } from "node:url";

// Report preview: renders the real report page against a stubbed client, so the
// edit mode can be captured in a screenshot without a browser login.
export default defineConfig({
  root: "preview-report",
  plugins: [react()],
  resolve: {
    alias: [
      {
        find: "@/lib/supabase",
        replacement: fileURLToPath(new URL("./preview-report/stub-supabase.ts", import.meta.url)),
      },
      { find: "@", replacement: fileURLToPath(new URL("./src", import.meta.url)) },
    ],
  },
  build: { outDir: "/home/sandbox/w/pv2", emptyOutDir: true },
});
