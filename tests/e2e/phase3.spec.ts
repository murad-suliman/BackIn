import { expect, test, type Browser, type Page } from "@playwright/test";
import { db, invite, join, offer, resetData, services, visitor, type Session } from "../db/helpers";
import { point } from "./camera";
import { ownerWithShop } from "./helpers";

test.beforeEach(async () => {
  await resetData();
  await fetch("http://127.0.0.1:54324/api/v1/messages", { method: "DELETE" });
});

const shot = (page: Page, name: string) => page.screenshot({ path: `test-results/${name}.png`, fullPage: true });
const cardOf = async (contact: string) =>
  (await db.query("select c.id, c.scan_code, c.view_token from public.cards c join public.customers u on u.id = c.customer_id where $1 in (u.phone, u.email)", [contact])).rows[0];
const daysPass = () => db.query("update public.visits set visited_at = visited_at - interval '1 day', visited_on = visited_on - 1");
const PHONE = "+353850000020";

/** An owner signed in on `page`, with everything a shop needs, and a barber signed in on a phone of their own. */
async function openShop(page: Page, browser: Browser, stamps = 3) {
  const home = await ownerWithShop(page, "owner@example.com", "Royal Barber");
  const shop = home.split("/").pop()!;
  // The database only takes the owner's own session, so the test borrows a second one.
  const { rows } = await db.query("select id from auth.users where email = 'owner@example.com'");
  await db.query("update auth.users set encrypted_password = extensions.crypt('test-only', extensions.gen_salt('bf')) where id = $1", [rows[0].id]);
  const client = visitor();
  await client.auth.signInWithPassword({ email: "owner@example.com", password: "test-only" });
  const owner = { id: rows[0].id, client, token: "" } as Session;
  await offer(owner, shop, stamps);
  await services(owner, shop);
  const token = await invite(owner, shop, "Mark", "+353850000003");
  const barber = await (await browser.newContext()).newPage();
  await barber.goto(`/join/${token}`);
  await barber.getByRole("button", { name: "Send me a code" }).click();
  await barber.getByLabel("6-digit code").fill("123456");
  await expect(barber.getByRole("heading", { name: "Scan a card" })).toBeVisible();
  return { home, shop, owner, barber };
}
const scan = async (page: Page, home: string, code: string) => {
  point(code);
  await page.goto(`${home}/scan`);
};

test("S1, V1, V3, X1: prices, a scan, a stamp the customer sees, a second one with the PIN, and a reversal", async ({ page, browser }) => {
  const { home, shop, barber } = await openShop(page, browser);
  await page.goto(home);
  await page.getByRole("link", { name: "Services and prices" }).click();
  await page.getByLabel("Price of service 1").fill("abc");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Enter a price for each service you offer")).toBeVisible();
  await page.getByLabel("Price of service 1").fill("22.50");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Saved. Past visits keep their old price.")).toBeVisible();
  await shot(page, "services");
  await page.goto(`${home}/staff`);
  await page.getByLabel("New 4-digit PIN").fill("1234");
  await page.getByRole("button", { name: "Save PIN" }).click();
  await expect(page.getByText("PIN saved.")).toBeVisible();

  await join(shop, { name: "Conor Walsh", contact: PHONE });
  const card = await cardOf(PHONE);
  const customer = await (await browser.newContext()).newPage();
  await customer.goto(`/c/${card.view_token}`);
  await expect(customer.getByRole("list", { name: "0 of 3 stamps" })).toBeVisible();

  await scan(barber, home, card.scan_code);
  await expect(barber.getByRole("heading", { name: "Conor" })).toBeVisible();
  await expect(barber.getByText("Walsh")).toHaveCount(0);
  await expect(barber.getByLabel("Amount paid")).toHaveValue("22.50");
  await shot(barber, "till-visit");
  await barber.getByRole("button", { name: "Skin fade" }).click();
  await expect(barber.getByLabel("Amount paid")).toHaveValue("28");
  await barber.getByRole("button", { name: "Confirm, add 1 stamp" }).click();
  await expect(barber.getByRole("heading", { name: "1 stamp added" })).toBeVisible();
  await shot(barber, "till-done");
  await expect(customer.getByRole("list", { name: "1 of 3 stamps" })).toBeVisible({ timeout: 10_000 }); // no reload
  await expect(customer.getByText("Skin fade")).toBeVisible();

  await barber.getByRole("button", { name: "Scan next" }).click();
  await expect(barber.getByRole("heading", { name: "Conor already has today's stamp" })).toBeVisible();
  await barber.getByRole("button", { name: "Approve extra stamp" }).click();
  await expect(barber.getByText("Choose why.", { exact: true })).toBeVisible();
  await barber.getByRole("button", { name: "Paid for someone else too" }).click();
  await barber.getByLabel("Owner PIN").fill("9999");
  await barber.getByRole("button", { name: "Approve extra stamp" }).click();
  await expect(barber.getByText("That PIN is wrong.")).toBeVisible();
  await shot(barber, "till-extra");
  await barber.getByLabel("Owner PIN").fill("1234");
  await barber.getByRole("button", { name: "Approve extra stamp" }).click();
  await expect(barber.getByText("Conor: 2 of 3 stamps")).toBeVisible();

  await page.goto(`${home}/visits`);
  await expect(page.getByText("Conor Walsh")).toHaveCount(2);
  await expect(page.getByText("Approved by the owner: Paid for someone else too")).toBeVisible();
  await page.getByRole("button", { name: "Reverse" }).first().click();
  await page.getByRole("button", { name: "Money returned" }).click();
  await shot(page, "visits");
  await page.getByRole("button", { name: "Reverse visit" }).click();
  await expect(page.getByText("Reversed by Owner: Money returned")).toBeVisible();
  await expect(customer.getByRole("list", { name: "1 of 3 stamps" })).toBeVisible({ timeout: 10_000 });
  // A barber has no way in.
  expect((await barber.goto(`${home}/visits`))?.status()).toBe(404);
});

test("V5, V6, R1, R2, R4: other codes, a search, a full card, and using the reward", async ({ page, browser }) => {
  const { home, shop, owner, barber } = await openShop(page, browser);
  await scan(barber, home, "https://example.com/menu");
  await expect(barber.getByRole("heading", { name: "This card is not from your shop" })).toBeVisible();

  await join(shop, { name: "Conor Walsh", contact: PHONE });
  const card = await cardOf(PHONE);
  const { Haircut } = await services(owner, shop);
  for (let i = 0; i < 2; i++) {
    const add = { p_visit_id: crypto.randomUUID(), p_card_id: card.id, p_service_id: Haircut, p_amount_cents: 2200 };
    expect((await owner.client.rpc("record_visit", add)).data.status).toBe("stamped");
    await daysPass();
  }
  point("");
  await barber.goto(`${home}/scan`);
  await barber.getByRole("button", { name: "No phone? Find by number" }).click();
  await barber.getByLabel("Customer's mobile or email").fill("085 000");
  await barber.getByRole("button", { name: "Open card" }).click();
  await expect(barber.getByText("Enter a valid mobile number")).toBeVisible();
  await barber.getByLabel("Customer's mobile or email").fill("085 000 0021");
  await barber.getByRole("button", { name: "Open card" }).click();
  await expect(barber.getByText("No card with this number or email in your shop.")).toBeVisible();
  await barber.getByLabel("Customer's mobile or email").fill("085 000 0020");
  await barber.getByRole("button", { name: "Open card" }).click();
  await expect(barber.getByText("2 of 3 stamps")).toBeVisible();
  await barber.getByRole("button", { name: "Confirm, add 1 stamp" }).click();
  await expect(barber.getByText("Card full. Reward ready: Free haircut")).toBeVisible();
  await barber.getByRole("button", { name: "Use it now" }).click();
  await barber.getByLabel("Last 3 digits").fill("999");
  await barber.getByRole("button", { name: "Use reward" }).click();
  await expect(barber.getByText("Those digits do not match this card. Ask again.")).toBeVisible();
  await shot(barber, "till-reward");

  const customer = await (await browser.newContext()).newPage();
  await customer.goto(`/c/${card.view_token}`);
  await expect(customer.getByRole("heading", { name: "Ready to use: Free haircut" })).toBeVisible();
  await shot(customer, "customer-reward");
  await barber.getByLabel("Last 3 digits").fill("020");
  await barber.getByRole("button", { name: "Use reward" }).click();
  await expect(barber.getByRole("heading", { name: "Reward used" })).toBeVisible();
  await expect(customer.getByText("Reward used: Free haircut")).toBeVisible({ timeout: 10_000 });
});

test("R3, R4: a customer with an email, while emails are off: the owner approves on their own phone", async ({ page, browser }) => {
  const { home, shop, owner } = await openShop(page, browser);
  await join(shop, { name: "Eve Ryan", contact: "eve@example.com" });
  const card = await cardOf("eve@example.com");
  const { Haircut } = await services(owner, shop);
  for (let i = 0; i < 3; i++) {
    await owner.client.rpc("record_visit", { p_visit_id: crypto.randomUUID(), p_card_id: card.id, p_service_id: Haircut, p_amount_cents: 2200 });
    await daysPass();
  }
  await scan(page, home, card.scan_code);
  await page.getByRole("button", { name: "Use it now" }).click();
  await page.getByRole("button", { name: "Send Eve a code by email" }).click();
  await expect(page.getByText("We cannot send emails yet. The owner can approve this reward.")).toBeVisible();
  await expect(page.getByLabel("Owner PIN")).toHaveCount(0);
  await page.getByRole("button", { name: "Customer cannot open their email" }).click();
  await page.getByRole("button", { name: "Approve reward" }).click();
  await expect(page.getByRole("heading", { name: "Reward used" })).toBeVisible();
});

test("O1, O2, O4: without internet the page opens and keeps visits, then sends each one once", async ({ page, browser }) => {
  const { home, shop, barber } = await openShop(page, browser);
  await join(shop, { name: "Conor Walsh", contact: PHONE });
  const card = await cardOf(PHONE);
  point("");
  await barber.goto(`${home}/scan`);
  await expect.poll(() => barber.evaluate(async () => (await (await caches.open("scan")).keys()).length)).toBeGreaterThan(3);

  await barber.context().setOffline(true);
  await scan(barber, home, card.scan_code);
  await expect(barber.getByText("No internet. Visits are saved on this phone.")).toBeVisible();
  await expect(barber.getByText("Card read. The name and stamps show when you are back online.")).toBeVisible();
  await expect(barber.getByRole("button", { name: /reward/i })).toHaveCount(0);
  await shot(barber, "till-offline");
  await barber.getByRole("button", { name: "Save visit" }).click();
  await expect(barber.getByRole("heading", { name: "Visit saved on this phone" })).toBeVisible();
  await expect(barber.getByText("1 visit is waiting for the internet")).toBeVisible();
  // A second scan of the same card today. It will be refused later, and the barber must hear about it.
  await barber.getByRole("button", { name: "Scan next" }).click();
  await barber.getByRole("button", { name: "Save visit" }).click();
  await expect(barber.getByText("2 visits are waiting for the internet")).toBeVisible();
  const kept = await barber.evaluate(() => JSON.stringify({ ...localStorage }));
  expect(kept).not.toContain("Conor");
  expect((await db.query("select 1 from public.visits")).rows).toHaveLength(0);

  await barber.context().setOffline(false);
  await expect(barber.getByText("That card already had a stamp that day.")).toBeVisible({ timeout: 10_000 });
  await expect(barber.getByText(/waiting for the internet/)).toHaveCount(0);
  await expect(barber.getByText("No internet.")).toHaveCount(0);
  expect((await db.query("select staff_name, stamped from public.visits")).rows).toEqual([{ staff_name: "Mark", stamped: true }]);
  await barber.getByRole("button", { name: "OK" }).click();
  await expect(barber.getByText("That card already had a stamp that day.")).toHaveCount(0);
  await barber.reload();
  expect((await db.query("select 1 from public.visits")).rows).toHaveLength(1);
});
