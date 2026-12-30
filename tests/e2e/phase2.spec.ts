import { expect, test, type Browser, type Page } from "@playwright/test";
import { db, resetData } from "../db/helpers";
import { MAILPIT, emailedCode, newOwner, ownerWithShop } from "./helpers";

test.beforeEach(async () => {
  await resetData();
  await fetch(`${MAILPIT}/messages`, { method: "DELETE" });
});

const phone = async (browser: Browser) => (await browser.newContext()).newPage();
const shot = (page: Page, name: string) => page.screenshot({ path: `test-results/${name}.png`, fullPage: true });

async function publish(page: Page) {
  const home = page.url();
  await page.getByRole("link", { name: "Services and prices" }).click();
  await page.getByLabel("Price of service 1").fill("22");
  await page.getByLabel("Price of service 3").fill("15");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Saved. Past visits")).toBeVisible();
  await page.goto(`${home}/look`);
  await page.getByLabel("Any other colour").fill("#0a5c36");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await page.goto(`${home}/reward`);
  await page.getByRole("button", { name: "6", exact: true }).click();
  await page.getByRole("button", { name: "Free beard trim" }).click();
  // Saving must not reset the choices, or a second save would store another offer.
  for (let i = 0; i < 2; i++) {
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByText("Saved", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "6", exact: true })).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("button", { name: "Free beard trim" })).toHaveAttribute("aria-pressed", "true");
  }
  await page.reload();
  await expect(page.getByRole("list", { name: "2 of 6 stamps" })).toBeVisible();
  await page.goto(`${home}/poster`);
  await expect(page.getByRole("img", { name: "QR code that opens your join page" })).toBeVisible();
  return page.getByLabel("Or share this link").inputValue();
}

async function fillIn(page: Page, name: string, contact: string) {
  await page.getByLabel("Full name").fill(name);
  await page.getByLabel("Mobile or email").fill(contact);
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
  await fillIn(first, "Seán Byrne", "085 000 0002");
  await first.getByLabel("Day").selectOption("31");
  await first.getByLabel("Month").selectOption("February");
  await first.getByRole("button", { name: "Get my card" }).click();
  await expect(first.getByRole("group", { name: "Birthday" })).toHaveAccessibleDescription(/Choose a day and a month/);
  await expect(first.getByLabel("Day")).toHaveValue("31");
  await first.getByLabel("Day").selectOption("14");
  await first.getByRole("button", { name: "Get my card" }).click();
  await expect(first.getByText("We sent it on WhatsApp to +353 85 000 0002")).toBeVisible();
  await shot(first, "customer-code");
  await first.getByLabel("6-digit code").fill("123456");
  await expect(first.getByRole("heading", { name: "Your card is ready, Seán" })).toBeVisible();
  await expect(first.getByRole("list", { name: "0 of 6 stamps" })).toBeVisible();
  await expect(first.getByRole("img", { name: "Your personal code" })).toBeVisible();
  await shot(first, "customer-card");
  await first.waitForURL(/\/c\//); // the heading can show a moment before the address changes
  const card = new URL(first.url()).pathname;

  // Scanning the shop's code again on the same phone offers the card.
  await first.goto(link);
  await expect(first.getByRole("link", { name: "Open my card" })).toHaveCSS("background-color", "rgb(10, 92, 54)");
  await expect(first.getByRole("link", { name: "Terms and privacy" })).toHaveCSS("color", "rgb(10, 92, 54)");
  await first.getByRole("checkbox").check();
  await shot(first, "customer-again");
  await first.getByRole("link", { name: "Open my card" }).click();
  await expect(first).toHaveURL(new RegExp(`${card}$`));

  const second = await phone(browser);
  await second.goto(link);
  await fillIn(second, "Sean", "+353 85 000 0002");
  await second.getByLabel("Day").selectOption("30");
  await second.getByLabel("Month").selectOption("December");
  await second.getByRole("checkbox").check();
  await second.getByRole("button", { name: "Get my card" }).click();
  await second.getByLabel("6-digit code").fill("123456");
  await expect(second.getByRole("heading", { name: "Welcome back, Seán" })).toBeVisible();
  await expect(second).toHaveURL(new RegExp(`${card}(\\?|$)`));

  await second.getByRole("link", { name: "Reminders and privacy" }).click();
  await expect(second.getByText("Reminders are on.")).toBeVisible();
  await expect(second.getByText("Birthday: 14 February")).toBeVisible();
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

test("J4, J7, J11: errors sit under the wrong field, and an email in the same field gets its code by email", async ({ page, browser }) => {
  await ownerWithShop(page, "owner@example.com", "Royal Barber");
  const customer = await phone(browser);
  await customer.goto(await publish(page));
  const name = customer.getByLabel("Full name");
  const contact = customer.getByLabel("Mobile or email");
  const send = () => customer.getByRole("button", { name: "Get my card" }).click();

  await fillIn(customer, "12", "123");
  await customer.getByRole("checkbox").check();
  await send();
  await expect(name).toHaveAccessibleDescription(/Enter your full name/);
  await expect(contact).toHaveAccessibleDescription(/Enter a valid mobile number/);
  await shot(customer, "customer-errors");
  await expect(name).toHaveValue("12");
  await expect(customer.getByRole("checkbox")).toBeChecked();

  await fillIn(customer, "Eve Ryan", "eve@");
  await send();
  await expect(contact).toHaveAccessibleDescription(/Enter a valid email address/);
  await expect(name).not.toHaveAttribute("aria-invalid", "true");

  // Looks right, but no message can be sent: only the test numbers work without a provider.
  await contact.fill("085 123 4567");
  await send();
  await expect(contact).toHaveAccessibleDescription(/could not send a code to this number/);
  await expect(customer.getByText("That did not work")).toHaveCount(0);

  await contact.fill("Eve@example.com");
  await send();
  await expect(customer.getByText("We sent it by email to eve@example.com")).toBeVisible();
  const code = await emailedCode("eve@example.com");
  await customer.getByLabel("6-digit code").fill(code === "000000" ? "111111" : "000000");
  await expect(customer.getByText("That code is wrong or has expired")).toBeVisible();
  await customer.getByRole("button", { name: "Change details or send again" }).click();
  await expect(contact).toHaveValue("Eve@example.com");
  await customer.waitForTimeout(1100); // Supabase leaves a gap between two emails to one address: 1 second locally.
  await send();
  await expect(customer.getByText("We sent it by email to eve@example.com")).toBeVisible();
  await expect
    .poll(async () => (await (await fetch(`${MAILPIT}/search?query=${encodeURIComponent("to:eve@example.com")}`)).json()).messages.length)
    .toBe(2);
  await customer.getByLabel("6-digit code").fill(await emailedCode("eve@example.com"));
  await expect(customer.getByRole("heading", { name: "Your card is ready, Eve" })).toBeVisible();
  const saved = await db.query("select full_name, channel, phone, reminders from public.customers");
  expect(saved.rows).toEqual([{ full_name: "Eve Ryan", channel: "email", phone: null, reminders: true }]);
});

test("J9: an owner who tries their own QR code stays signed in", async ({ page }) => {
  const shop = await ownerWithShop(page, "owner@example.com", "Royal Barber");
  await page.goto(await publish(page));
  await fillIn(page, "Test", "085 000 0002");
  await page.getByRole("button", { name: "Get my card" }).click();
  await page.getByLabel("6-digit code").fill("123456");
  await expect(page.getByRole("heading", { name: "Your card is ready, Test" })).toBeVisible();
  await page.goto(`${shop}/poster`);
  await expect(page.getByText("1 customer joined")).toBeVisible();
});

test("J8, K1: unknown links, and a shop that is not ready, show nothing", async ({ page, browser }) => {
  await newOwner(page, "owner@example.com", "Royal Barber");
  const code = (await db.query("select join_code from public.shops")).rows[0].join_code;
  const visitor = await phone(browser);
  for (const path of [`/s/${code}`, `/s/${code}/terms`, "/s/nope", "/c/nope", "/c/nope/privacy"]) {
    await visitor.goto(path);
    await expect(visitor.getByRole("heading", { name: "This page is not available" })).toBeVisible();
    expect(await visitor.content()).not.toContain("Royal Barber");
  }
});
