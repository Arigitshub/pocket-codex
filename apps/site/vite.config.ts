import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";

export default defineConfig({
  base: "/pocket-codex/",
  build: {
    outDir: "../../docs",
    emptyOutDir: true
  },
  plugins: [react()],
  resolve: {
    alias: {
      "@pocket-codex/protocol": path.resolve(__dirname, "../../packages/protocol/src/index.ts")
    }
  },
  server: {
    port: 4173
  }
});
