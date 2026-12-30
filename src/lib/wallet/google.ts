import "server-only";
import { createSign } from "node:crypto";
import { initials } from "@/components/ui";
import { env } from "@/lib/env";
import { t } from "@/messages/en";
import { readyText, type googleConfig, type WalletCard } from "./config";

type Config = NonNullable<ReturnType<typeof googleConfig>>;

function jwt(config: Config, claims: object) {
  const part = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const body = `${part({ alg: "RS256", typ: "JWT" })}.${part({ iss: config.GOOGLE_SERVICE_ACCOUNT.client_email, iat: Math.floor(Date.now() / 1000), ...claims })}`;
  return `${body}.${createSign("RSA-SHA256").update(body).sign(config.GOOGLE_SERVICE_ACCOUNT.private_key, "base64url")}`;
}

async function accessToken(config: Config) {
  const assertion = jwt(config, {
    aud: "https://oauth2.googleapis.com/token",
    scope: "https://www.googleapis.com/auth/wallet_object.issuer",
    exp: Math.floor(Date.now() / 1000) + 600,
  });
  const response = await fetch(`${config.GOOGLE_API_URL ?? "https://oauth2.googleapis.com"}/token`, {
    method: "POST",
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }),
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error(`google token ${response.status}`);
  return ((await response.json()) as { access_token: string }).access_token;
}

const api = async (config: Config) => {
  const token = await accessToken(config);
  return (method: string, path: string, body: object) =>
    fetch(`${config.GOOGLE_API_URL ?? "https://walletobjects.googleapis.com"}/walletobjects/v1/${path}`, {
      method,
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(8000),
    });
};

const picture = (path: string, description: string) => ({
  sourceUri: { uri: `${env().APP_URL}/${path}` },
  contentDescription: { defaultValue: { language: "en", value: description } },
});
const classId = (config: Config, card: WalletCard) => `${config.GOOGLE_ISSUER_ID}.${card.shopId}`;
const objectId = (config: Config, card: WalletCard) => `${config.GOOGLE_ISSUER_ID}.${card.id}`;

const shopClass = (config: Config, card: WalletCard) => ({
  id: classId(config, card),
  issuerName: card.shop,
  programName: t.wallet.program,
  programLogo: picture(card.logo ? `logo/${card.logo}` : `wallet/logo?c=${card.color.slice(1)}&t=${encodeURIComponent(initials(card.shop))}`, card.shop),
  hexBackgroundColor: card.color,
  countryCode: "IE",
  reviewStatus: "UNDER_REVIEW",
});

/** What changes after a visit. */
const state = (card: WalletCard) => ({
  state: "ACTIVE",
  loyaltyPoints: { label: t.wallet.stamps, balance: { string: `${card.stamps}/${card.needed}` } },
  heroImage: picture(`wallet/stamps?c=${card.color.slice(1)}&s=${card.stamps}&n=${card.needed}`, t.card.stamps(card.stamps, card.needed)),
  textModulesData: [
    { id: "reward", header: t.wallet.reward, body: card.reward },
    { id: "ready", header: t.wallet.ready, body: readyText(card) },
  ],
});

/** Creates or refreshes the shop and the card at Google, and returns the address of Google's save page. */
export async function googleSaveLink(config: Config, card: WalletCard, token: string) {
  const call = await api(config);
  const upsert = async (kind: "loyaltyClass" | "loyaltyObject", item: { id: string } & Record<string, unknown>) => {
    let response = await call("POST", kind, item);
    if (response.status === 409) response = await call("PATCH", `${kind}/${item.id}`, item); // it exists
    if (!response.ok) throw new Error(`google ${kind} ${response.status}`);
  };
  await upsert("loyaltyClass", shopClass(config, card));
  const object = { id: objectId(config, card), classId: classId(config, card) };
  await upsert("loyaltyObject", {
    ...object,
    ...state(card),
    barcode: { type: "QR_CODE", value: card.code!, alternateText: t.card.show },
    linksModuleData: { uris: [{ id: "card", uri: `${env().APP_URL}/c/${token}`, description: t.wallet.more }] },
  });
  const claims = { aud: "google", typ: "savetowallet", origins: [env().APP_URL], payload: { loyaltyObjects: [object] } };
  return `https://pay.google.com/gp/v/save/${jwt(config, claims)}`;
}

/** Asks Google to show a notification too. Google shows 3 a day at most. */
export async function updateGoogle(config: Config, card: WalletCard, deleted = false) {
  const body = deleted ? { state: "INACTIVE" } : { ...state(card), notifyPreference: "NOTIFY_ON_UPDATE" };
  const response = await (await api(config))("PATCH", `loyaltyObject/${objectId(config, card)}`, body);
  if (!response.ok) throw new Error(`google update ${response.status}`);
}
