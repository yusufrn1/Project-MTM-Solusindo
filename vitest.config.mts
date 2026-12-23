import { defineConfig } from "vitest/config";
import { loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tsconfigPaths from "vite-tsconfig-paths";

export default defineConfig(({ mode }) => ({
  plugins: [tsconfigPaths(), react()],
  test: {
    unstubGlobals: true,
    coverage: {
      provider: "v8",
      include: ["lib/**/*.ts", "app/**/actions.ts"],
      exclude: ["lib/prisma.ts", "lib/auth.ts", "**/*.test.{ts,tsx}"],
      reporter: ["text", "html"],
      thresholds: { lines: 70, branches: 60 },
    },
    projects: [
      {
        test: {
          name: "unit",
          include: [
            "{lib,app,components}/**/*.test.{ts,tsx}",
            "tests/{access-control,password,produk-validation,session-store,skema,ubah-produk-action,ubah-ulasan-action}.test.ts",
            "tests/{crypto,eksternal}/**/*.test.ts",
            "tests/api/cuaca.test.ts",
          ],
        },
      },
      {
        test: {
          name: "integrasi",
          include: ["tests/integrasi/**/*.test.ts"],
          env: loadEnv(mode, process.cwd(), ""),
          setupFiles: ["./tests/setup-integrasi.ts"],
          fileParallelism: false,
        },
      },
    ],
  },
}));
