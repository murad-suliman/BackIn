import { beforeAll, expect, it } from "vitest";
import { db, invite, join, newShop, offer, resetData, services, user, visitor, type Session } from "./helpers";

let owner: Session, other: Session, barber: Session;
let card: { id: string; view_token: string; scan_code: string }, second: typeof card, visit: string;
const guest = visitor();
const register = (id: string, token: string, device = "phone1") =>
  guest.rpc("apple_register", { p_card_id: id, p_token: token, p_device: device, p_push_token: "ab12" });

beforeAll(async () => {
  await resetData();
  [owner, other, barber] = await Promise.all([user({ email: "a@example.com" }), user({ email: "b@example.com" }), user({ phone: "353850000010" })]);
  const shop = await newShop(owner, "Shop A");
  await newShop(other, "Shop B");
  await offer(owner, shop, 3);
  const { Haircut } = await services(owner, shop);
  await barber.client.rpc("accept_invite", { p_token: await invite(owner, shop, "Mark", "+353850000010") });
  await join(shop, { contact: "+353850000020" });
  await join(shop, { contact: "+353850000021" });
  [card, second] = (await db.query("select id, view_token, scan_code from public.cards order by created_at")).rows;
  visit = crypto.randomUUID();
  await barber.client.rpc("record_visit", { p_visit_id: visit, p_card_id: card.id, p_service_id: Haircut, p_amount_cents: 2200 });
});

it("W6, W7: only a card's own token registers, reads or removes it", async () => {
  expect((await register(card.id, second.view_token)).data).toBeNull();
  expect((await register(card.id, "")).data).toBeNull();
  expect((await register(card.id, card.view_token, "google")).data).toBeNull();
  expect((await register(card.id, card.view_token)).data).toBe("created");
  expect((await register(card.id, card.view_token)).data).toBe("exists");
  const remove = (token: string) => guest.rpc("apple_unregister", { p_card_id: card.id, p_token: token, p_device: "phone1" });
  expect((await remove(second.view_token)).data).toBe(false);
  expect((await guest.rpc("wallet_card", { p_token: card.id })).data).toBeNull();
  for (let i = 2; i <= 10; i++) expect((await register(card.id, card.view_token, `phone${i}`)).data).toBe("created");
  expect((await register(card.id, card.view_token, "phone11")).data).toBeNull();
  const changed = await guest.rpc("apple_changed", { p_device: "phone1", p_since: null });
  expect(changed.data).toHaveLength(1);
  expect((await guest.rpc("apple_changed", { p_device: "phone1", p_since: changed.data[0].changed_at })).data).toEqual([]);
  await db.query("update public.cards set stamps = 2 where id = $1", [card.id]);
  expect((await guest.rpc("apple_changed", { p_device: "phone1", p_since: changed.data[0].changed_at })).data).toHaveLength(1);
  expect((await remove(card.view_token)).data).toBe(true);
  expect((await guest.rpc("apple_changed", { p_device: "phone1", p_since: null })).data).toEqual([]);
});

it("W8: staff get the state to send and never the customer's link or code; other shops and guests get nothing", async () => {
  const { data } = await barber.client.rpc("wallet_after_visit", { p_visit_id: visit });
  expect(data).toMatchObject({ id: card.id, shop: "Shop A", needed: 3 });
  for (const secret of [card.view_token, card.scan_code, "35385"]) expect(JSON.stringify(data)).not.toContain(secret);
  expect((await other.client.rpc("wallet_after_visit", { p_visit_id: visit })).error?.message).toBe("not_allowed");
  expect((await guest.rpc("wallet_after_visit", { p_visit_id: visit })).error).not.toBeNull();
});

it("W9: registrations go with the card", async () => {
  await guest.rpc("saved_to_google", { p_token: card.view_token });
  await db.query("delete from public.customers where id = (select customer_id from public.cards where id = $1)", [card.id]);
  expect((await db.query("select 1 from public.wallet_passes")).rows).toHaveLength(0);
});
