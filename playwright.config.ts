import { defineConfig, devices } from "@playwright/test";
import { resolve } from "node:path";

export const fixtureUrl = "http://localhost:3175";
export const fixtureSecret = "rizurf-playwright-local-fixture-secret-for-signed-cookies";
export const fixtureState = resolve("test-results", "fixture-state.json");
export const adminAddress = "admin@rizurf.example";
export const teamAddress = "recruiter@rizurf.example";

export default defineConfig({
  testDir: "./tests",
  fullyParallel: false,
  workers: 1,
  timeout: 150_000,
  expect: { timeout: 18_000 },
  use: {
    ...devices["Desktop Chrome"],
    channel: process.env.RIZURF_TEST_BROWSER || "chrome",
    baseURL: fixtureUrl,
    permissions: ["microphone"],
    launchOptions: { args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] },
    screenshot: "only-on-failure",
  },
  webServer: {
    command: "node --require ./tests/fixture-services.cjs node_modules/next/dist/bin/next start --hostname localhost --port 3175",
    url: fixtureUrl,
    timeout: 70_000,
    reuseExistingServer: false,
    env: {
      NEXTAUTH_URL: fixtureUrl,
      NEXTAUTH_SECRET: fixtureSecret,
      GOOGLE_CLIENT_ID: "fixture-google-client",
      GOOGLE_CLIENT_SECRET: "fixture-google-secret",
      ADMIN_GOOGLE_REFRESH_TOKEN: "fixture-admin-token",
      OPENAI_API_KEY: "fixture-openai-key",
      OPENAI_BASE_URL: "https://api.openai.com/v1",
      ADMIN_EMAIL: adminAddress,
      ALLOWED_EMAILS: teamAddress,
      DRIVE_ROOT_FOLDER_NAME: "Rizurf Hiring",
      APP_TIMEZONE: "Asia/Kuala_Lumpur",
      RIZURF_FIXTURE_STATE: fixtureState,
      NO_PROXY: "localhost,127.0.0.1,www.googleapis.com,oauth2.googleapis.com,sheets.googleapis.com,api.openai.com",
    },
  },
});
