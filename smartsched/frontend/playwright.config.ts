import { defineConfig, devices } from "@playwright/test";

process.env.PLAYWRIGHT_BROWSERS_PATH ??= "/opt/pw-browsers";
const PORT = Number(process.env.PW_PORT ?? 3100);
/**
 * Every browser spec runs against the REAL FastAPI backend (there is no mock API). Start the e2e backend
 * first: FastAPI on SQLite with the real Bahar 2026 workbooks, the seeded admin and a full-term run,
 * booking clock inside the term (smartsched/deploy/pod-ci/gates/e2e-backend-entry.sh; pod CI gate
 * e2e-real.sh does the same in Docker). Then:
 *
 *   E2E_REAL=1 NEXT_PUBLIC_API_URL=http://127.0.0.1:8000 npx playwright test
 *
 * E2E_REAL=1 states that the backend is up; without it every spec skips with a pointer to this comment.
 * e2e/global-setup.ts checks the backend and resolves the run ids the specs need.
 */
const REAL = process.env.E2E_REAL === "1";
const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://127.0.0.1:8000";
// a second, empty backend (B-SETUP-02): the same finished build in front of it, one port further
const EMPTY_API_URL = process.env.E2E_PREBUILT ? process.env.E2E_EMPTY_API_URL : undefined;
if (EMPTY_API_URL) process.env.E2E_EMPTY_WEB ??= `http://127.0.0.1:${PORT + 1}`;

export default defineConfig({
  testDir: "./e2e",
  testMatch: /(analytics|as-[a-z-]+|parity-[a-z-]+|real-backend|bookings|calendar|languages|motion-audit|smoke|admin-gaps|reserve|wave1|studio-calendar-sweep|shell-admin-sweep|phase19|visual-quality|approval-first|sign-in|channels|followups-ui|wave2|intake|studio-relaxation|consent|integrity-r1|loop-r1-laneD|loop-r1-laneF|loop-r1-laneB|loop-r1-laneA|loop-r1-laneH|loop-r1-laneE|loop-r2-lane[A-Z]|w3-[a-z]+|cal-[a-z-]+|charts-a11y|wg-[a-z-]+|vo-[a-z-]+|au-[a-z-]+|hx-[a-z-]+|rf-[a-z-]+|ui-alignment|helper-file-router|r18-back)\.spec\.ts/,
  globalSetup: REAL ? "./e2e/global-setup.ts" : undefined,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["github"]] : "list",
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "chromium", testIgnore: /(intake|integrity-r1)\.spec\.ts/, use: { ...devices["Desktop Chrome"] } },
    // design-system gate on a phone: 390 × 844, touch (pointer: coarse), visual-quality.spec.ts only
    { name: "mobile", testMatch: /visual-quality\.spec\.ts/, use: { ...devices["Desktop Chrome"], viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } },
    // intake commits the real workbooks into 2026-BAHAR (board assignments linked to ~8 500 requests, list rows
    // taken from the file) and cannot put that back: listed last, so with one worker it runs after every other spec
    // and no spec reads its leftovers (e2e-stabilisation 2026-10-16). Not a `dependencies` edge: that would skip
    // intake whenever any earlier spec failed.
    // integrity-r1 publishes a week run as the term's timetable: after every other spec too, before intake
    { name: "integrity", testMatch: /integrity-r1\.spec\.ts/, use: { ...devices["Desktop Chrome"] } },
    { name: "intake", testMatch: /intake\.spec\.ts/, use: { ...devices["Desktop Chrome"] } },
  ],
  webServer: [
    {
      // E2E_PREBUILT=1: the caller (pod CI gates/e2e-real.sh) has just run `next build`; building twice cost minutes
      command: process.env.E2E_PREBUILT ? `npx next start -p ${PORT}` : `npx next build && npx next start -p ${PORT}`,
      url: `http://127.0.0.1:${PORT}/login`,
      reuseExistingServer: !process.env.CI,
      timeout: 300_000,
      env: {
        NEXT_PUBLIC_API_URL: API_URL,
      },
    },
    ...(EMPTY_API_URL
      ? [{ command: `npx next start -p ${PORT + 1}`, url: `http://127.0.0.1:${PORT + 1}/login`, reuseExistingServer: !process.env.CI, timeout: 300_000, env: { BACKEND_URL: EMPTY_API_URL } }]
      : []),
  ],
});
