import { defineConfig, devices } from "@playwright/test";
import { readdirSync, existsSync } from "node:fs";

// Chromium is pre-installed; discover it instead of running `playwright install`.
function findChromium(): string | undefined {
  const root = "/opt/pw-browsers";
  if (!existsSync(root)) return undefined;
  const dirs = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort();
  for (const d of dirs.reverse()) {
    const p = `${root}/${d}/chrome-linux/chrome`;
    if (existsSync(p)) return p;
  }
  return undefined;
}
const executablePath = process.env.PW_CHROMIUM || findChromium();
const launchOptions = executablePath ? { executablePath, args: ["--no-sandbox"] } : {};

const PORT = Number(process.env.E2E_PORT ?? 3100);
// E2E_MODE=build uses a production build; default is dev (robust against half-built pages elsewhere).
const server =
  process.env.E2E_MODE === "build"
    ? `NEXT_DIST_DIR=.next-e2e-${PORT} npx next build && NEXT_DIST_DIR=.next-e2e-${PORT} npx next start -p ${PORT}`
    : `NEXT_DIST_DIR=.next-e2e-${PORT} npx next dev -p ${PORT}`;

// The Google Calendar specs run against e2e/fake-google.ts (never the real Google). The app is pointed at it here;
// without an existing connection row none of this has any effect on other specs.
const FAKE_PORT = Number(process.env.FAKE_GOOGLE_PORT ?? PORT + 1);
const googleEnv = {
  GOOGLE_CLIENT_ID: "fake-client-id",
  GOOGLE_CLIENT_SECRET: "fake-client-secret",
  GOOGLE_OAUTH_BASE: `http://localhost:${FAKE_PORT}`,
  GOOGLE_API_BASE: `http://localhost:${FAKE_PORT}`,
};

// Automatic backups write to a folder (never Vercel Blob) while testing; the cron route is guarded by this secret.
const backupEnv = { AUTOBACKUP_DIR: `/tmp/dl-e2e-backups-${PORT}`, CRON_SECRET: "e2e-cron-secret" };

export default defineConfig({
  testDir: "e2e",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: `http://localhost:${PORT}`,
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
    launchOptions,
  },
  webServer: [
    {
      command: server,
      url: `http://localhost:${PORT}/login`,
      reuseExistingServer: true,
      timeout: 300_000,
      env: { ...(process.env as Record<string, string>), ...googleEnv, ...backupEnv },
    },
    {
      command: "npx tsx e2e/fake-google.ts",
      url: `http://localhost:${FAKE_PORT}/__admin/state`,
      reuseExistingServer: true,
      timeout: 60_000,
      env: { ...(process.env as Record<string, string>), FAKE_GOOGLE_PORT: String(FAKE_PORT) },
    },
  ],
  projects: [
    { name: "setup", testMatch: /auth\.setup\.ts/, use: { ...devices["Desktop Chrome"], launchOptions } },
    {
      name: "desktop",
      testIgnore: [/auth\.setup\.ts/, /mobile\.spec\.ts/],
      use: { ...devices["Desktop Chrome"], storageState: "e2e/.auth/user.json", launchOptions },
      dependencies: ["setup"],
    },
    {
      name: "mobile",
      testMatch: /(mobile|invoice-create|payments|quotes|bookings|checklist|customised|deposit-delivery|doc-lifecycle)\.spec\.ts/,
      use: { ...devices["Pixel 5"], storageState: "e2e/.auth/user.json", launchOptions },
      dependencies: ["setup"],
    },
  ],
});
