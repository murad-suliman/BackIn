import { expect, test, type Page } from "@playwright/test";
import { PDFDocument } from "pdf-lib";
import { readFile } from "node:fs/promises";
import { db, resetData } from "../db/helpers";
import { MAILPIT, emailedCode, newOwner } from "./helpers";

test.beforeEach(async () => {
  await resetData();
  await fetch(`${MAILPIT}/messages`, { method: "DELETE" });
});

const shot = (page: Page, name: string) => page.screenshot({ path: `test-results/${name}.png`, fullPage: true });
const next = (page: Page) => page.getByRole("button", { name: "Continue" }).click();
const at = (page: Page, title: string, step: number) =>
  Promise.all([expect(page.getByRole("heading", { name: title, level: 1 })).toBeVisible(), expect(page.getByText(`Step ${step} of 8`)).toBeVisible()]);

test("W1 to W5, B1, B3, L1, L2, G1, M1, Q1: from sign-up to a printed poster, alone", async ({ page, browser }) => {
  await page.goto("/signup");
  await expect(page.getByText("Step 1 of 8")).toBeVisible();
  const home = await newOwner(page, "owner@example.com", "Royal Barber");
  const code = (await db.query("select join_code from public.shops")).rows[0].join_code;
  const customer = await (await browser.newContext()).newPage();

  await at(page, "Services and prices", 3);
  await page.goto(`${home}/reward`); // too early
  await at(page, "Services and prices", 3);
  await next(page);
  await expect(page.getByRole("alert").filter({ hasText: "at least one service" })).toBeVisible();
  await page.getByLabel("Price of service 1").fill("22");
  await page.getByLabel("Price of service 2").fill("28");
  await page.getByLabel("Price of service 3").fill("15");
  await shot(page, "5-3-services");
  await next(page);

  await at(page, "Colour and logo", 4);
  await expect(page.getByText("RB", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Yellow" }).click();
  const card = page.locator("section", { has: page.getByRole("list", { name: "2 of 5 stamps" }) }).last();
  await expect(card).toHaveCSS("color", "rgb(20, 22, 27)");
  await page.getByRole("button", { name: "Dark green" }).click();
  await expect(card).toHaveCSS("color", "rgb(255, 255, 255)");
  await page.getByLabel("Logo picture").setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("no") });
  await expect(page.getByText("This file cannot be used")).toBeVisible();
  const picture = await page.context().newPage();
  await picture.setViewportSize({ width: 900, height: 500 });
  await picture.setContent(`<body style="margin:0;display:grid;place-items:center;height:100vh;background:#fff;font:700 190px serif;color:#b3261e">✂ RB</body>`);
  await page.getByLabel("Logo picture").setInputFiles({ name: "logo.png", mimeType: "image/png", buffer: await picture.screenshot() });
  await picture.close();
  await expect(page.getByRole("button", { name: "Change logo" })).toBeVisible();
  await expect(page.getByText("This file cannot be used")).toHaveCount(0);
  await shot(page, "5-4-look");
  await next(page);

  await at(page, "Reward", 5);
  await expect(page.getByText("A gift worth €22 after €110 of paid visits, about 17% off.")).toBeVisible();
  await page.getByRole("button", { name: "6", exact: true }).click();
  await page.getByRole("button", { name: "Free skin fade" }).click();
  await expect(page.getByText("A gift worth €28 after €132")).toBeVisible();
  await shot(page, "5-5-reward");
  await next(page);

  await at(page, "Reminders", 6);
  const second = page.getByRole("region", { name: "Second message" });
  await expect(second.getByText("Royal Barber: We'd like to see you again. There's an offer on your card.")).toBeVisible();
  await page.getByRole("button", { name: "No offer" }).click();
  await expect(second.getByText("Royal Barber: We'd like to see you again. Your stamps are waiting for you.")).toBeVisible();
  await second.getByRole("button", { name: "Time for a tidy-up?" }).click();
  for (let i = 0; i < 8; i++) await second.getByRole("button", { name: "Fewer days" }).click();
  await expect(second.getByRole("button", { name: "Fewer days" })).toBeDisabled(); // a week after the first
  await shot(page, "5-6-reminders");

  // Leaves, and signs in again on another phone: the look and the reward are done, the reminders are not.
  const phone = await (await browser.newContext()).newPage();
  await fetch(`${MAILPIT}/messages`, { method: "DELETE" });
  await phone.goto("/login");
  await phone.getByLabel("Email or mobile number").fill("owner@example.com");
  await phone.getByRole("button", { name: "Send me a code" }).click();
  await phone.getByLabel("6-digit code").fill(await emailedCode("owner@example.com"));
  await at(phone, "Reminders", 6);
  await phone.getByRole("link", { name: "Back" }).click();
  await expect(phone.getByRole("button", { name: "Free skin fade" })).toHaveAttribute("aria-pressed", "true");

  await next(page);
  await at(page, "Staff", 7);
  await shot(page, "5-7-staff");
  await page.getByRole("link", { name: "I work alone, skip" }).click();

  await at(page, "Check and publish", 8);
  await expect(page.getByRole("link", { name: "Reward 6 stamps: Free skin fade" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Reminders 2 of 2 on" })).toBeVisible();
  await shot(page, "5-8-publish");
  await page.getByRole("button", { name: "Publish" }).click();
  await expect(page.getByText("Accept the data processing agreement to publish.")).toBeVisible();
  await customer.goto(`/s/${code}`);
  await expect(customer.getByRole("heading", { name: "This page is not available" })).toBeVisible();
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Publish" }).click();

  await expect(page.getByRole("heading", { name: "You are live" })).toBeVisible();
  await shot(page, "5-9-poster");
  const waiting = page.waitForEvent("download");
  await page.getByRole("link", { name: "Download poster (PDF)" }).click();
  const file = await waiting;
  expect(file.suggestedFilename()).toBe("backin-poster.pdf");
  await file.saveAs("test-results/5-poster.pdf");
  const pdf = await PDFDocument.load(await readFile("test-results/5-poster.pdf"));
  expect(pdf.getPages().map((p) => [Math.round(p.getWidth()), Math.round(p.getHeight())])).toEqual([[595, 842]]);

  await customer.goto(await page.getByLabel("Or share this link").inputValue());
  await expect(customer.getByRole("heading", { name: "Every 6 visits: Free skin fade" })).toBeVisible();
  const logo = customer.locator("header img");
  expect(await logo.evaluate((i: HTMLImageElement) => i.decode().then(() => [i.naturalWidth, i.naturalHeight]))).toEqual([512, 512]);
  await shot(customer, "5-join");
  await customer.getByRole("link", { name: "Terms and privacy" }).click();
  await expect(customer.getByText("Use it within 6 months.")).toBeVisible();

  await page.getByRole("link", { name: "Go to my shop" }).click();
  await shot(page, "5-home");
  await page.getByRole("link", { name: "Reminders" }).click();
  await expect(page.getByText("of 8")).toHaveCount(0);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await page.goto(`${home}/publish`);
  await expect(page.getByRole("heading", { name: "Royal Barber" })).toBeVisible();
  expect((await customer.goto(`${home}/poster/pdf`))?.url()).toMatch(/\/login$/);
});
