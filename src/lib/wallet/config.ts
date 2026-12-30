import "server-only";
import { z } from "zod";
import { showDay } from "@/lib/dates";
import { t } from "@/messages/en";

/** Certificates and keys are pasted into Vercel as base64, because line breaks get lost there. */
const pem = z.string().transform((v) => (v.includes("-----BEGIN") ? v : Buffer.from(v, "base64").toString()));
const Apple = z.object({
  APPLE_TEAM_ID: z.string().min(1),
  APPLE_PASS_TYPE_ID: z.string().startsWith("pass."),
  APPLE_PASS_CERT: pem,
  APPLE_PASS_KEY: pem,
  APPLE_PUSH_URL: z.url().default("https://api.push.apple.com"), // changed in tests only
});
const Google = z.object({
  GOOGLE_ISSUER_ID: z.string().regex(/^\d+$/),
  GOOGLE_SERVICE_ACCOUNT: z
    .string()
    .transform((v) => JSON.parse(v.trimStart().startsWith("{") ? v : Buffer.from(v, "base64").toString()))
    .pipe(z.object({ client_email: z.string(), private_key: z.string() })),
  GOOGLE_API_URL: z.url().optional(), // set in tests only
});

/** Null until the keys are set, so the app runs without them. A half or wrong setup is an error in the log. */
export function appleConfig() {
  if (!process.env.APPLE_PASS_CERT) return null;
  const { data, error } = Apple.safeParse(process.env);
  if (error) console.error("apple wallet settings", error.issues.map((i) => i.path.join(".")).join(", "));
  return data ?? null;
}
export function googleConfig() {
  if (!process.env.GOOGLE_SERVICE_ACCOUNT) return null;
  try {
    return Google.parse(process.env);
  } catch {
    console.error("google wallet settings"); // no details: they could contain the key
    return null;
  }
}

/** What the database says about a card. `code` is only there for the customer. */
export type WalletCard = {
  id: string; shopId: string; shop: string; color: string; stamps: number; needed: number; reward: string;
  logo: string | null; changedAt: string; ready: { name: string; until: string | null }[]; google: boolean; iphones: string[]; code?: string;
};

/** No message is sent when a reward runs out, so its last day is always part of the text. */
export const readyText = (card: WalletCard) => card.ready.map((r) => (r.until ? t.wallet.until(r.name, showDay(r.until)) : r.name)).join(", ") || t.wallet.none;
