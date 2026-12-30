import { afterEach, expect, it, vi } from "vitest";
import { appleConfig, googleConfig } from "@/lib/wallet/config";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

it("W1: without keys both wallets are off", () => {
  vi.stubEnv("APPLE_PASS_CERT", "");
  vi.stubEnv("GOOGLE_SERVICE_ACCOUNT", "");
  expect([appleConfig(), googleConfig()]).toEqual([null, null]);
});

it("W1: a half or wrong setup is off too, and the log names the setting but never its value", () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubEnv("APPLE_PASS_CERT", "secret-value");
  vi.stubEnv("GOOGLE_SERVICE_ACCOUNT", "secret-value");
  expect([appleConfig(), googleConfig()]).toEqual([null, null]);
  const said = JSON.stringify(log.mock.calls);
  expect(said).toContain("APPLE_TEAM_ID");
  expect(said).not.toContain("secret-value");
});
