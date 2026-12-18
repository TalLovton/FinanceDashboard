import path from "node:path";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./src"),
      // Synthetic dashboard snapshots, for tests and the dev gallery only (never imported by production code).
      "@snapshot": path.resolve(import.meta.dirname, "../docs/evidence"),
    },
  },
  server: {
    fs: { allow: [".."] },
    // Local mode: the dev server forwards /v1 to the local Owner API and adds the dev token from the owner's shell.
    // The token is read here (Node side) and never reaches the browser bundle.
    proxy: {
      "/v1": {
        target: process.env.OWNER_API_URL ?? "http://127.0.0.1:8000",
        changeOrigin: true,
        headers: process.env.OWNER_DEV_TOKEN ? { Authorization: `Bearer ${process.env.OWNER_DEV_TOKEN}` } : {},
      },
    },
  },
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./src/test/setup.ts"],
    css: false,
    exclude: ["**/node_modules/**", "dist/**", "e2e/**"], // Playwright specs run with `npm run e2e`
  },
});
