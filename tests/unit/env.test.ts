import { afterEach, expect, it, vi } from "vitest";
import { env } from "@/lib/env";

vi.mock("server-only", () => ({}));
afterEach(() => vi.unstubAllEnvs());

it("uses APP_URL, or else the address Vercel provides", () => {
  vi.stubEnv("SUPABASE_URL", "http://127.0.0.1:54321");
  vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "key");
  vi.stubEnv("APP_URL", "");
  vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "backin.vercel.app");
  expect(env().APP_URL).toBe("https://backin.vercel.app");
  vi.stubEnv("APP_URL", "https://app.example.ie");
  expect(env().APP_URL).toBe("https://app.example.ie");
});

it("stops when settings are missing", () => {
  vi.stubEnv("SUPABASE_URL", "");
  expect(() => env()).toThrow();
});
