import { expect, test, type Browser, type Page } from "@playwright/test";
import { db, resetData } from "../db/helpers";
import { MAILPIT, emailedCode, ownerWithShop } from "./helpers";

test.beforeEach(async () => {
  await resetData();
  await fetch(`${MAILPIT}/messages`, { method: "DELETE" });
});

const phone = async (browser: Browser) => (await browser.newContext()).newPage();
const shot = (page: Page, name: string) => page.screenshot({ path: `test-results/${name}.png`, fullPage: true });

async function publish(page: Page) {
  await page.getByRole("link", { name: "Loyalty card and QR code" }).click();
  await page.getByRole("button", { name: "6", exact: true }).click();
  await page.getByRole("button", { name: "Free beard trim" }).click();
  await page.getByLabel("Your colour").fill("#0a5c36");
  await page.getByRole("button", { name: "Save and get my QR code" }).click();
  await expect(page.getByRole("img", { name: "QR code that opens your join page" })).toBeVisible();
  // Saving must not reset the choices, or a second save would store another offer.
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("button", { name: "6", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "Free beard trim" })).toHaveAttribute("aria-pressed", "true");
  await page.reload();
  await expect(page.getByRole("list", { name: "1 of 6 stamps" })).toBeVisible();
  return page.getByLabel("Or share this link").inputValue();
}

async function fillIn(page: Page, name: string, mobile: string) {
  await page.getByLabel("First name").fill(name);
  await page.getByLabel("Mobile number").fill(mobile);
}

test("P1, J1, J2, K4, C1, C3, D1: from the QR code to a card, back again on a new phone, then deleted", async ({ page, browser }) => {
  await ownerWithShop(page, "owner@example.com", "Royal Barber");
  const link = await publish(page);
  await shot(page, "offer");

  const first = await phone(browser);
  await first.goto(link);
  await expect(first.getByRole("heading", { name: "Every 6 visits: Free beard trim" })).toBeVisible();
  await expect(first.getByRole("checkbox")).not.toBeChecked();
  await shot(first, "customer-join");
  await first.getByRole("link", { name: "Terms and privacy" }).click();
  await expect(first.getByText("Royal Barber is responsible for your data")).toBeVisible();
  await first.getByRole("link", { name: "Back" }).click();
  await fillIn(first, "Seán", "085 000 0002");
  await first.getByRole("button", { name: "Get my card" }).click();
  await expect(first.getByText("We sent it on WhatsApp to +353 85 000 0002")).toBeVisible();
  await shot(first, "customer-code");
  await first.getByLabel("6-digit code").fill("123456");
  await expect(first.getByRole("heading", { name: "Your card is ready, Seán" })).toBeVisible();
  await expect(first.getByRole("list", { name: "0 of 6 stamps" })).toBeVisible();
  await expect(first.getByRole("img", { name: "Your personal code" })).toBeVisible();
  await shot(first, "customer-card");
  const card = new URL(first.url()).pathname;

  // Scanning the shop's code again on the same phone offers the card.
  await first.goto(link);
  await first.getByRole("link", { name: "Open my card" }).click();
  await expect(first).toHaveURL(new RegExp(`${card}$`));

  const second = await phone(browser);
  await second.goto(link);
  await fillIn(second, "Sean", "+353 85 000 0002");
  await second.getByRole("checkbox").check();
  await second.getByRole("button", { name: "Get my card" }).click();
  await second.getByLabel("6-digit code").fill("123456");
  await expect(second.getByRole("heading", { name: "Welcome back, Seán" })).toBeVisible();
  expect(new URL(second.url()).pathname).toBe(card);

  await second.getByRole("link", { name: "Reminders and privacy" }).click();
  await expect(second.getByText("Reminders are on.")).toBeVisible();
  await second.getByRole("button", { name: "Stop reminders" }).click();
  await expect(second.getByText("Reminders are off.")).toBeVisible();
  await shot(second, "customer-privacy");

  await page.reload();
  await expect(page.getByText("1 customer joined")).toBeVisible();

  await second.getByRole("button", { name: "Delete my data" }).click();
  await second.getByRole("button", { name: "Send code and delete" }).click();
  await second.getByLabel("6-digit code").fill("123456");
  await expect(second.getByRole("heading", { name: "Your data is deleted" })).toBeVisible();
  await first.goto(card);
  await expect(first.getByRole("heading", { name: "This page is not available" })).toBeVisible();
  await first.goto(link);
  await expect(first.getByRole("heading", { name: "Every 6 visits" })).toBeVisible();
  await expect(first.getByText("You already have a card")).toHaveCount(0);
});

test("J4, J7: a customer without WhatsApp switches to email and keeps what they typed", async ({ page, browser }) => {
  await ownerWithShop(page, "owner@example.com", "Royal Barber");
  const customer = await phone(browser);
  await customer.goto(await publish(page));
  await fillIn(customer, "Eve", "123");
  await customer.getByRole("checkbox").check();
  await customer.getByRole("button", { name: "Get my card" }).click();
  await expect(customer.getByRole("alert").filter({ hasText: "valid mobile" })).toBeVisible();
  await expect(customer.getByLabel("First name")).toHaveValue("Eve");
  await expect(customer.getByRole("checkbox")).toBeChecked();
  await customer.getByLabel("Mobile number").fill("085 000 0003");
  await customer.getByRole("button", { name: "Get my card" }).click();
  await customer.getByRole("button", { name: "No WhatsApp? Use email" }).click();
  await expect(customer.getByLabel("Mobile number")).toHaveValue("085 000 0003");
  await customer.getByLabel("Email", { exact: true }).fill("Eve@example.com");
  await shot(customer, "customer-email");
  await customer.getByRole("button", { name: "Get my card" }).click();
  await expect(customer.getByText("We sent it by email to eve@example.com")).toBeVisible();
  const code = await emailedCode("eve@example.com");
  await customer.getByLabel("6-digit code").fill(code === "000000" ? "111111" : "000000");
  await expect(customer.getByText("That code is wrong or has expired")).toBeVisible();
  await customer.getByLabel("6-digit code").fill(code);
  await expect(customer.getByRole("heading", { name: "Your card is ready, Eve" })).toBeVisible();
  const saved = await db.query("select channel, phone_confirmed, reminders from public.customers");
  expect(saved.rows).toEqual([{ channel: "email", phone_confirmed: false, reminders: true }]);
});

test("J9: an owner who tries their own QR code stays signed in", async ({ page }) => {
  const shop = await ownerWithShop(page, "owner@example.com", "Royal Barber");
  await page.goto(await publish(page));
  await fillIn(page, "Test", "085 000 0002");
  await page.getByRole("button", { name: "Get my card" }).click();
  await page.getByLabel("6-digit code").fill("123456");
  await expect(page.getByRole("heading", { name: "Your card is ready, Test" })).toBeVisible();
  await page.goto(`${shop}/card`);
  await expect(page.getByText("1 customer joined")).toBeVisible();
});

test("J8, K1: unknown links, and a shop that is not ready, show nothing", async ({ page, browser }) => {
  await ownerWithShop(page, "owner@example.com", "Royal Barber");
  const code = (await db.query("select join_code from public.shops")).rows[0].join_code;
  const visitor = await phone(browser);
  for (const path of [`/s/${code}`, `/s/${code}/terms`, "/s/nope", "/c/nope", "/c/nope/privacy"]) {
    await visitor.goto(path);
    await expect(visitor.getByRole("heading", { name: "This page is not available" })).toBeVisible();
    expect(await visitor.content()).not.toContain("Royal Barber");
  }
});
