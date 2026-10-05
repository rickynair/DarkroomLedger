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
  webServer: {
    command: server,
    url: `http://localhost:${PORT}/login`,
    reuseExistingServer: true,
    timeout: 300_000,
  },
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
