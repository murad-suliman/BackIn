import { expect, type Page } from "@playwright/test";
import { openDoors } from "../db/helpers";

export const MAILPIT = "http://127.0.0.1:54324/api/v1";

export async function emailedCode(to: string) {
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

/** Steps 1 and 2 of the setup. Ends on step 3. */
export async function newOwner(page: Page, email: string, name: string) {
  await page.goto("/signup");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Mobile number").fill("085 123 4567");
  await page.getByRole("button", { name: "Send me a code" }).click();
  await page.getByLabel("6-digit code").fill(await emailedCode(email));
  await expect(page.getByRole("heading", { name: "Shop details" })).toBeVisible();
  await page.getByLabel("Shop name").fill(name);
  await page.getByLabel("Address").fill("1 Main Street, Dublin");
  await page.getByLabel("Shop phone").fill("01 234 5678");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "Services and prices" })).toBeVisible();
  return new URL(page.url()).pathname.replace("/services", "");
}

/** An open shop, without walking through the setup. Phase 5 tests do that. */
export async function ownerWithShop(page: Page, email: string, name: string) {
  const home = await newOwner(page, email, name);
  await openDoors(home.split("/").pop()!);
  await page.goto(home);
  await expect(page.getByRole("heading", { name })).toBeVisible();
  return home;
}
