import { defineConfig } from "vitest/config";

// Files share one local database, so they run one at a time.
export default defineConfig({
  test: { include: ["tests/db/**/*.test.ts", "tests/unit/**/*.test.ts"], fileParallelism: false, testTimeout: 20_000, hookTimeout: 30_000 },
  // server-only stops a build that would send server code to the browser. It has no meaning here.
  resolve: { alias: { "@": new URL("./src", import.meta.url).pathname, "server-only": new URL("./tests/unit/empty.ts", import.meta.url).pathname } },
});
