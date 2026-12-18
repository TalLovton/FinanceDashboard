import { randomBytes } from "node:crypto";
import { defineConfig } from "@playwright/test";

/**
 * Local end-to-end run (D11: no cloud). Two servers are started for the run:
 *  - the Owner API on the synthetic demo data (in memory, so every run starts from the same state);
 *  - the Vite dev server, which adds the dev token to /v1 on the Node side.
 * The dev token is generated here, per run, and handed to the two child processes through their environment only.
 * It is never written to a file, a report or a screenshot. Specs run in file order on one worker because the import
 * and plan specs change the API's in-memory state.
 */
const API_PORT = 8801;
const WEB_PORT = 5199;
const runSecret = randomBytes(24).toString("hex");

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [["list"]],
  use: {
    baseURL: `http://127.0.0.1:${WEB_PORT}`,
    locale: "he-IL",
    timezoneId: "Asia/Jerusalem",
    trace: "off",
    screenshot: "off",
    video: "off",
  },
  projects: [{ name: "chromium", use: { browserName: "chromium" } }],
  webServer: [
    {
      command: `uv run uvicorn services.owner.app:app --host 127.0.0.1 --port ${API_PORT}`,
      cwd: "..",
      port: API_PORT,
      reuseExistingServer: false,
      timeout: 60_000,
      env: { OWNER_DEV_TOKEN: runSecret, OWNER_SEED_DEMO: "1" },
    },
    {
      command: `npx vite --host 127.0.0.1 --port ${WEB_PORT} --strictPort --bypass-lock`,
      port: WEB_PORT,
      reuseExistingServer: false,
      timeout: 60_000,
      env: { OWNER_DEV_TOKEN: runSecret, OWNER_API_URL: `http://127.0.0.1:${API_PORT}` },
    },
  ],
});
