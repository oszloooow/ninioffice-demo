import { defineConfig, devices } from "@playwright/test";

const PORT = 4320;

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  // Lebih dari ini WebKit sering kehabisan waktu saat Mac sedang sibuk.
  workers: 3,
  timeout: 120_000,
  reporter: "list",
  use: { baseURL: `http://127.0.0.1:${PORT}`, locale: "id-ID", timezoneId: "Asia/Jakarta" },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "webkit", use: { ...devices["Desktop Safari"] } },
  ],
  // Menguji hasil build statis, sama seperti yang dideploy.
  webServer: {
    command: `npm run build && node e2e/serve.mjs ${PORT}`,
    url: `http://127.0.0.1:${PORT}`,
    reuseExistingServer: false,
    timeout: 180_000,
  },
});
