import { expect, test, type Page } from "@playwright/test";
import { db, resetData, user } from "../db/helpers";

const MAILPIT = "http://127.0.0.1:54324/api/v1";
test.beforeAll(() => db.connect().then(() => undefined));
test.afterAll(() => db.end());
test.beforeEach(async () => {
  await resetData();
  await fetch(`${MAILPIT}/messages`, { method: "DELETE" });
});

async function emailedCode(to: string) {
  let code: string | undefined;
  await expect
    .poll(async () => {
      const found = await (await fetch(`${MAILPIT}/search?query=${encodeURIComponent(`to:${to}`)}`)).json();
      if (!found.messages?.length) return false;
      const mail = await (await fetch(`${MAILPIT}/message/${found.messages[0].ID}`)).json();
      code = mail.HTML.match(/\b\d{6}\b/)?.[0];
      return Boolean(code);
    })
    .toBe(true);
  return code!;
}

async function ownerWithShop(page: Page, email: string, name: string) {
  await page.goto("/signup");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Mobile number").fill("085 123 4567");
  await page.getByRole("button", { name: "Send me a code" }).click();
  await page.getByLabel("6-digit code").fill(await emailedCode(email));
  await expect(page.getByRole("heading", { name: "Your shop" })).toBeVisible();
  await page.getByLabel("Shop name").fill(name);
  await page.getByLabel("Address").fill("1 Main Street, Dublin");
  await page.getByLabel("Shop phone").fill("01 234 5678");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name })).toBeVisible();
  return new URL(page.url()).pathname;
}

test("A1, S1, I1, R3, M1: owner signs up, invites a barber, the barber joins, then loses access", async ({ page, browser }) => {
  const shop = await ownerWithShop(page, "owner@example.com", "Royal Barber");
  await page.screenshot({ path: "test-results/owner-home.png" });

  await page.getByRole("link", { name: "Staff" }).click();
  await page.getByLabel("Name").fill("Yazan");
  await page.getByLabel("Mobile number").fill("085 000 0002");
  await page.getByRole("button", { name: "Create invite" }).click();
  const link = await page.getByLabel("Or copy this link").inputValue();
  const whatsapp = new URL((await page.getByRole("link", { name: "Send on WhatsApp" }).getAttribute("href"))!);
  expect(whatsapp.pathname).toBe("/353850000002");
  expect(whatsapp.searchParams.get("text")).toContain(link);
  await expect(page.getByText("Invite not used yet")).toBeVisible();
  await page.screenshot({ path: "test-results/staff.png", fullPage: true });

  const phone = await (await browser.newContext()).newPage();
  await phone.goto(link);
  await expect(phone.getByRole("heading", { name: "Royal Barber invited you" })).toBeVisible();
  await phone.screenshot({ path: "test-results/join.png" });
  await phone.getByRole("button", { name: "Send me a code" }).click();
  await phone.getByLabel("6-digit code").fill("123456");
  await expect(phone.getByRole("heading", { name: "You are signed in" })).toBeVisible();
  await expect(phone.getByRole("link", { name: "Staff" })).toHaveCount(0);

  for (const path of ["staff", "details"]) {
    await phone.goto(`${shop}/${path}`);
    await expect(phone.getByRole("heading", { name: "Page not found" })).toBeVisible();
  }
  await phone.goto(shop);
  await expect(phone.getByRole("heading", { name: "You are signed in" })).toBeVisible();

  await page.reload();
  await page.getByRole("button", { name: "Remove Yazan" }).click();
  await page.getByRole("button", { name: "Remove", exact: true }).click();
  await expect(page.getByText("Barber · active")).toHaveCount(0);

  await phone.reload();
  await expect(phone.getByRole("heading", { name: "Page not found" })).toBeVisible();
  await phone.getByRole("link", { name: "Go to my shop" }).click();
  await expect(phone.getByRole("heading", { name: "You have no shop access" })).toBeVisible();
  await phone.goto(link);
  await expect(phone.getByRole("heading", { name: "This invite no longer works" })).toBeVisible();
});

test("T6: an owner who opens another shop's address sees nothing about it", async ({ page, browser }) => {
  const shopA = await ownerWithShop(page, "a@example.com", "Shop A");
  const other = await (await browser.newContext()).newPage();
  await ownerWithShop(other, "b@example.com", "Shop B");
  for (const path of ["", "/staff", "/details"]) {
    await other.goto(shopA + path);
    await expect(other.getByRole("heading", { name: "Page not found" })).toBeVisible();
    expect(await other.content()).not.toContain("Shop A");
  }
  await other.goto("/platform");
  await expect(other.getByRole("heading", { name: "Page not found" })).toBeVisible();
});

test("A2: a wrong code does not sign in, and the form keeps what was typed", async ({ page }) => {
  await page.goto("/signup");
  await page.getByLabel("Email").fill("owner@example.com");
  await page.getByLabel("Mobile number").fill("123");
  await page.getByRole("button", { name: "Send me a code" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "valid mobile" })).toBeVisible();
  await expect(page.getByLabel("Email")).toHaveValue("owner@example.com");
  await page.getByLabel("Mobile number").fill("0851234567");
  await page.getByRole("button", { name: "Send me a code" }).click();
  const code = await emailedCode("owner@example.com");
  await page.getByLabel("6-digit code").fill(code === "000000" ? "111111" : "000000");
  await expect(page.getByText("That code is wrong or has expired")).toBeVisible();
  await page.goto("/go");
  await expect(page).toHaveURL(/\/login$/);
});

test("A3: signing in with an unknown email or number creates nothing and reveals nothing", async ({ page }) => {
  await user({ email: "known@example.com" });
  const answers: string[] = [];
  for (const who of ["known@example.com", "unknown@example.com", "085 999 9999"]) {
    await page.goto("/login");
    await page.getByLabel("Email or mobile number").fill(who);
    await page.getByRole("button", { name: "Send me a code" }).click();
    answers.push((await page.getByText("is on its way").innerText()).replace(/If .* has/, "If X has"));
  }
  expect(new Set(answers).size).toBe(1);
  expect((await db.query("select email from auth.users")).rows).toEqual([{ email: "known@example.com" }]);
});

test("a returning barber and the platform admin land in the right place", async ({ page, browser }) => {
  await ownerWithShop(page, "owner@example.com", "Royal Barber");
  const admin = await user({ email: "platform@example.com" });
  await db.query("insert into public.platform_admins (user_id) values ($1)", [admin.id]);
  const other = await (await browser.newContext()).newPage();
  await other.goto("/login");
  await other.getByLabel("Email or mobile number").fill("platform@example.com");
  await other.getByRole("button", { name: "Send me a code" }).click();
  await other.getByLabel("6-digit code").fill(await emailedCode("platform@example.com"));
  await expect(other.getByRole("heading", { name: "Shops" })).toBeVisible();
  await expect(other.getByText("Royal Barber")).toBeVisible();

  const barber = await user({ phone: "353850000003" });
  const shopId = (await db.query("select id from public.shops")).rows[0].id;
  await db.query(
    "insert into public.shop_members (shop_id, user_id, role, display_name, phone) values ($1, $2, 'barber', 'Omar', '+353850000003')",
    [shopId, barber.id],
  );
  await other.getByRole("button", { name: "Sign out" }).click();
  await other.getByLabel("Email or mobile number").fill("085 000 0003");
  await other.getByRole("button", { name: "Send me a code" }).click();
  await other.getByLabel("6-digit code").fill("123456");
  await expect(other.getByRole("heading", { name: "You are signed in" })).toBeVisible();
});

test("session cookies are hidden from scripts", async ({ page }) => {
  await ownerWithShop(page, "owner@example.com", "Royal Barber");
  const cookies = (await page.context().cookies()).filter((c) => c.name.startsWith("sb-"));
  expect(cookies.length).toBeGreaterThan(0);
  expect(cookies.every((c) => c.httpOnly)).toBe(true);
});
