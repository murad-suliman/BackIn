import { defineConfig } from "vitest/config";

// Files share one local database, so they run one at a time.
export default defineConfig({
  test: { include: ["tests/db/**/*.test.ts", "tests/unit/**/*.test.ts"], fileParallelism: false, testTimeout: 20_000, hookTimeout: 30_000 },
  resolve: { alias: { "@": new URL("./src", import.meta.url).pathname } },
});
