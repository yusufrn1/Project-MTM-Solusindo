import { defineConfig, devices } from "@playwright/test";
import { config } from "dotenv";

// Variabel dari .env.test diteruskan ke webServer (next build dan next start)
config({ path: ".env.test" });
const PORT = 3100; // berbeda dari next dev agar tidak memakai server pengembangan

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1, // satu basis data uji bersama
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "on-first-retry",
  },
  projects: [
    { name: "setup", testMatch: /.*\.setup\.ts/ },
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
      dependencies: ["setup"],
    },
  ],
  webServer: {
    command: `npm run build && npx next start -p ${PORT}`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
});
