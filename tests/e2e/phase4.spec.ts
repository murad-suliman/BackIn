import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join as path } from "node:path";
import { expect, request as http, test, devices } from "@playwright/test";
import { db, invite, join, newShop, offer, resetData, services, user } from "../db/helpers";
import { PASS_TYPE, standIns } from "./wallets";

let mocks: Awaited<ReturnType<typeof standIns>>;
test.beforeAll(async () => void (mocks = await standIns()));
test.afterAll(() => mocks.close());
test.beforeEach(async () => {
  await resetData();
  mocks.google.length = mocks.pushes.length = 0;
  mocks.state.googleDown = false;
});

const HOST = "http://localhost:3000";
async function setup() {
  const owner = await user({ email: "owner@example.com" });
  const shop = await newShop(owner, "Royal Barber");
  await offer(owner, shop, 3);
  const { Haircut } = await services(owner, shop);
  await join(shop, { name: "Conor Walsh", contact: "+353850000002" });
  const card = (await db.query("select id, view_token, scan_code from public.cards")).rows[0];
  return { owner, shop, Haircut, card };
}
function unzip(file: Buffer) {
  const dir = mkdtempSync(path(tmpdir(), "pass-"));
  writeFileSync(path(dir, "card.pkpass"), file);
  execFileSync("unzip", ["-q", "card.pkpass"], { cwd: dir });
  return dir;
}

test("W2, W3: each phone sees its own wallet, and the Apple pass is signed and holds the card", async ({ browser }) => {
  const { card } = await setup();
  for (const [device, apple, google] of [["iPhone 15", 1, 0], ["Pixel 7", 0, 1], ["Desktop Chrome", 1, 1]] as const) {
    const { defaultBrowserType: _, ...options } = devices[device]!;
    const page = await (await browser.newContext(options)).newPage();
    await page.goto(`${HOST}/c/${card.view_token}`);
    await expect(page.getByRole("link", { name: "Add to Apple Wallet" })).toHaveCount(apple);
    await expect(page.getByRole("link", { name: "Add to Google Wallet" })).toHaveCount(google);
    if (device === "iPhone 15") await page.screenshot({ path: "test-results/wallet-buttons.png", fullPage: true });
    await page.context().close();
  }
  const api = await http.newContext({ baseURL: HOST });
  const response = await api.get(`/c/${card.view_token}/apple`);
  expect(response.headers()["content-type"]).toBe("application/vnd.apple.pkpass");
  const dir = unzip(await response.body());
  const pass = JSON.parse(readFileSync(path(dir, "pass.json"), "utf8"));
  expect(pass).toMatchObject({ serialNumber: card.id, passTypeIdentifier: PASS_TYPE, logoText: "Royal Barber", authenticationToken: card.view_token });
  expect(pass.barcodes[0].message).toBe(card.scan_code);
  expect(pass.storeCard.headerFields[0].value).toBe("0/3");
  expect(JSON.stringify(pass)).not.toMatch(/Conor|353/);
  // Any change to the manifest breaks the signature.
  const verify = ["cms", "-verify", "-noverify", "-inform", "DER", "-in", "signature", "-content", "manifest.json", "-binary", "-out", "/dev/null"];
  execFileSync("openssl", verify, { cwd: dir, stdio: "ignore" });
  expect(Object.keys(JSON.parse(readFileSync(path(dir, "manifest.json"), "utf8"))).sort()).toEqual(
    ["icon.png", "icon@2x.png", "icon@3x.png", "logo@2x.png", "logo@3x.png", "pass.json", "strip@2x.png", "strip@3x.png"]);
  expect((await api.get(`/c/${"0".repeat(32)}/apple`)).status()).toBe(404);
  const picture = await api.get("/wallet/stamps?c=0a5c36&s=3&n=8");
  expect(picture.headers()["content-type"]).toBe("image/png");
  writeFileSync("test-results/wallet-stamps.png", await picture.body());
  writeFileSync("test-results/wallet-strip.png", readFileSync(path(dir, "strip@3x.png")));
  expect((await api.get("/wallet/stamps?c=0a5c36&s=3&n=5000")).status()).toBe(404);
});

test("W4, W9: Google gets the card once and no personal data, and deletion switches it off", async ({ page }) => {
  const { card, shop } = await setup();
  const api = await http.newContext({ baseURL: HOST, maxRedirects: 0 });
  mocks.state.googleDown = true;
  expect((await api.get(`/c/${card.view_token}/google`, { maxRedirects: 0 })).headers().location).toBe(`${HOST}/c/${card.view_token}?wallet=failed`);
  mocks.state.googleDown = false;
  for (let i = 0; i < 2; i++) {
    const { location } = (await api.get(`/c/${card.view_token}/google`, { maxRedirects: 0 })).headers();
    expect(location).toMatch(/^https:\/\/pay\.google\.com\/gp\/v\/save\//);
    const claims = JSON.parse(Buffer.from(location!.split(".")[3]!, "base64url").toString());
    expect(claims).toMatchObject({ aud: "google", typ: "savetowallet", payload: { loyaltyObjects: [{ id: `3388000000000000000.${card.id}`, classId: `3388000000000000000.${shop}` }] } });
  }
  expect(mocks.google.map((c) => `${c.method} ${c.path.split("/")[0]}`)).toEqual([
    "POST loyaltyClass", "POST loyaltyObject", "POST loyaltyClass", "PATCH loyaltyClass", "POST loyaltyObject", "PATCH loyaltyObject"]);
  expect(JSON.stringify(mocks.google)).not.toMatch(/Conor|Walsh|353/);
  expect((await db.query("select device from public.wallet_passes")).rows).toEqual([{ device: "google" }]);

  mocks.google.length = 0;
  await page.goto(`/c/${card.view_token}/privacy`);
  await page.getByRole("link", { name: "Delete my data" }).or(page.getByRole("button", { name: "Delete my data" })).click();
  await page.getByRole("button", { name: "Send code and delete" }).click();
  await page.getByLabel("6-digit code").fill("123456");
  await expect(page.getByRole("heading", { name: "Your data is deleted" })).toBeVisible();
  await expect.poll(() => mocks.google.map((c) => c.body)).toEqual([{ state: "INACTIVE" }]);
});

test("W5, W6: a stamp reaches both wallets, and an iPhone fetches only what changed", async ({ page }) => {
  const { owner, shop, card } = await setup();
  const api = await http.newContext({ baseURL: HOST });
  const headers = { Authorization: `ApplePass ${card.view_token}` };
  const registration = `/api/apple/v1/devices/phone1/registrations/${PASS_TYPE}`;
  const data = { pushToken: "abc123" };
  expect((await api.post(`${registration}/${card.id}`, { data, headers: { Authorization: "ApplePass wrong" } })).status()).toBe(401);
  expect((await api.post(`${registration}/${card.id}`, { data, headers })).status()).toBe(201);
  expect((await api.post(`${registration}/${card.id}`, { data, headers })).status()).toBe(200);
  expect((await api.get(registration.replace(PASS_TYPE, "pass.other"))).status()).toBe(404);
  const before = await (await api.get(registration)).json();
  expect(before.serialNumbers).toEqual([card.id]);
  expect((await api.get(registration, { params: { passesUpdatedSince: before.lastUpdated } })).status()).toBe(204);
  await api.get(`/c/${card.view_token}/google`, { maxRedirects: 0 });
  mocks.google.length = 0;

  // A barber's own page, so the whole way from the button to the wallets is tested.
  const token = await invite(owner, shop, "Mark", "+353850000003");
  await page.goto(`/join/${token}`);
  await page.getByRole("button", { name: "Send me a code" }).click();
  await page.getByLabel("6-digit code").fill("123456");
  await page.getByRole("button", { name: "No phone? Find by number" }).click();
  await page.getByLabel("Customer's mobile or email").fill("085 000 0002");
  await page.getByRole("button", { name: "Open card" }).click();
  await page.getByRole("button", { name: "Confirm, add 1 stamp" }).click();
  await expect(page.getByRole("heading", { name: "1 stamp added" })).toBeVisible();
  await expect.poll(() => mocks.pushes).toEqual([{ path: "/3/device/abc123", topic: PASS_TYPE, body: "{}" }]);
  await expect.poll(() => mocks.google).toMatchObject([{ method: "PATCH", body: { loyaltyPoints: { balance: { string: "1/3" } }, notifyPreference: "NOTIFY_ON_UPDATE" } }]);

  const changed = await (await api.get(registration, { params: { passesUpdatedSince: before.lastUpdated } })).json();
  expect(changed.serialNumbers).toEqual([card.id]);
  const fresh = await api.get(`/api/apple/v1/passes/${PASS_TYPE}/${card.id}`, { headers });
  expect(JSON.parse(readFileSync(path(unzip(await fresh.body()), "pass.json"), "utf8")).storeCard.headerFields[0].value).toBe("1/3");
  await page.waitForTimeout(1000); // past the second in which it changed
  const same = { ...headers, "If-Modified-Since": fresh.headers()["last-modified"]! };
  expect((await api.get(`/api/apple/v1/passes/${PASS_TYPE}/${card.id}`, { headers: same })).status()).toBe(304);
  expect((await api.get(`/api/apple/v1/passes/${PASS_TYPE}/${card.id}`)).status()).toBe(401);
  expect((await api.delete(`${registration}/${card.id}`, { headers })).status()).toBe(200);
  expect((await api.get(registration)).status()).toBe(204);
  expect((await api.post("/api/apple/v1/log", { data: { logs: ["test"] } })).status()).toBe(200);
});
