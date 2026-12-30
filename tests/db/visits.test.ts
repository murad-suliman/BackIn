import { createServer, type Server } from "node:http";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { codeAccount, db, invite, join, newShop, offer, resetData, services, user, visitor, type Session } from "./helpers";

const PHONE = "+353850000020";
let owner: Session, barber: Session, shop: string, haircut: string;

const member = async (who: string, phone: string) => {
  const session = await user({ phone: phone.slice(1) });
  await session.client.rpc("accept_invite", { p_token: await invite(owner, shop, who, phone) });
  return session;
};

beforeEach(async () => {
  await resetData();
  owner = await user({ email: "owner@example.com" });
  shop = await newShop(owner, "Royal Barber");
  await offer(owner, shop, 3);
  haircut = (await services(owner, shop)).Haircut!;
  barber = await member("Mark", "+353850000010");
});

type View = { id: string; name: string; stamps: number; needed: number; stampedToday: boolean; checkBy: string; rewards: { id: string; name: string }[]; last: unknown };
type Reply = { status: string; earned?: string | null; card: View; at?: string; by?: string; to?: string };

const cardOf = async (contact: string) =>
  (await db.query("select c.id, c.scan_code, c.stamps, c.view_token from public.cards c join public.customers u on u.id = c.customer_id where $1 in (u.phone, u.email)", [contact])).rows[0];
const newCard = async (contact = PHONE) => {
  await join(shop, { contact });
  return cardOf(contact);
};
const visit = async (cardId: string, more: Record<string, unknown> = {}, who = barber) => {
  const { data, error } = await who.client.rpc("record_visit", {
    p_visit_id: crypto.randomUUID(), p_card_id: cardId, p_service_id: haircut, p_amount_cents: 2200, ...more,
  });
  if (error) throw error;
  return data as Reply;
};
const redeem = async (rewardId: string, more: Record<string, unknown>, who = barber) => {
  const { data, error } = await who.client.rpc("redeem_reward", { p_visit_id: crypto.randomUUID(), p_reward_id: rewardId, ...more });
  if (error) throw error;
  return data as Reply;
};
/** Moves everything recorded so far back in time, as if it happened on earlier days. */
const daysPass = (n = 1) =>
  db.query("update public.visits set visited_at = visited_at - $1 * interval '1 day', visited_on = visited_on - $1::int", [n]);
/** Fills the card, one stamp a day, and returns the reward. */
const fill = async (cardId: string) => {
  for (let i = 0; i < 3; i++) {
    await visit(cardId);
    await daysPass();
  }
  return (await db.query("select id from public.rewards where card_id = $1 and redeemed_at is null and cancelled_at is null", [cardId])).rows[0].id as string;
};
const visits = async () => (await db.query("select * from public.visits order by recorded_at, visited_at")).rows;

describe("services and the PIN", () => {
  it("S1: a new price or name leaves past visits alone, and a service left out is archived", async () => {
    const c = await newCard();
    await visit(c.id);
    const now = await services(owner, shop, { haircut: 2500, Shave: 1200 });
    expect(now).toEqual({ haircut: haircut, Shave: expect.any(String) });
    expect((await visits())[0]).toMatchObject({ service_name: "Haircut", amount_cents: 2200, currency: "EUR", staff_name: "Mark" });
    expect((await barber.client.from("services").select("name").is("archived_at", null).order("position")).data).toEqual([{ name: "haircut" }, { name: "Shave" }]);
  });

  it("S2: only the owner changes them", async () => {
    const other = await user({ email: "b@example.com" });
    await newShop(other, "Other");
    for (const who of [barber, other]) {
      await expect(services(who, shop)).rejects.toMatchObject({ message: "not_allowed" });
      expect((await who.client.rpc("set_owner_pin", { p_shop_id: shop, p_pin: "1234" })).error?.message).toBe("not_allowed");
      expect((await who.client.rpc("has_owner_pin", { p_shop_id: shop })).data).toBe(false);
    }
    expect((await owner.client.rpc("set_owner_pin", { p_shop_id: shop, p_pin: "12a4" })).error?.message).toBe("not_allowed");
    expect((await owner.client.from("services").insert({ shop_id: shop, name: "X", price_cents: 1, position: 1 })).error?.code).toBe("42501");
  });
});

describe("visits", () => {
  it("V1: a scan shows what the barber needs, and a visit adds one stamp under their name", async () => {
    const c = await newCard();
    const { data } = await barber.client.rpc("open_card", { p_shop_id: shop, p_code: c.scan_code });
    expect(data).toEqual({ id: c.id, name: "Sean", stamps: 0, needed: 3, reward: "Free haircut", stampedToday: false, checkBy: "phone", last: null, rewards: [] });
    expect(await visit(c.id)).toMatchObject({ status: "stamped", earned: null, card: { stamps: 1, stampedToday: true, last: { service: "Haircut" } } });
    expect(await visits()).toMatchObject([{ staff_name: "Mark", stamped: true, kind: "paid", approval_reason: null }]);
    const page = await visitor().rpc("card_visits", { p_token: c.view_token });
    expect(page.data).toMatchObject([{ service: "Haircut", free: false }]);
    expect((await db.query("select actor_name from public.audit_log where action = 'visit.recorded'")).rows).toEqual([{ actor_name: "Mark" }]);
  });

  it("V2: the same visit sent again, or twice at once, counts once", async () => {
    const c = await newCard();
    const p_visit_id = crypto.randomUUID();
    const replies = await Promise.all([1, 2, 3].map(() => visit(c.id, { p_visit_id })));
    expect(replies.map((r) => [r.status, r.card.stamps])).toEqual([["stamped", 1], ["stamped", 1], ["stamped", 1]]);
    expect(await visits()).toHaveLength(1);
    const twoPhones = await newCard("+353850000021");
    const race = await Promise.all([visit(twoPhones.id), visit(twoPhones.id, {}, owner)]);
    expect(race.map((r) => r.status).sort()).toEqual(["already_today", "stamped"]);
  });

  it("V3: a second stamp the same day needs a reason and the owner", async () => {
    const c = await newCard();
    await visit(c.id);
    expect(await visit(c.id)).toMatchObject({ status: "already_today", card: { stamps: 1 } });
    const ask = { p_reason: "Second paid visit today" };
    expect((await visit(c.id, { ...ask, p_pin: "1234" })).status).toBe("no_pin");
    await owner.client.rpc("set_owner_pin", { p_shop_id: shop, p_pin: "1234" });
    expect((await visit(c.id, { ...ask, p_pin: "9999" })).status).toBe("wrong_pin");
    expect((await visit(c.id, ask)).status).toBe("wrong_pin");
    expect(await visit(c.id, { ...ask, p_pin: "1234" })).toMatchObject({ status: "stamped", card: { stamps: 2 } });
    expect(await visit(c.id, ask, owner)).toMatchObject({ status: "stamped", earned: "Free haircut" });
    expect((await visits()).map((v) => v.approval_reason)).toEqual([null, ask.p_reason, ask.p_reason]);
  });

  it("V3: the day is the shop's day, not UTC", async () => {
    await db.query("update public.shops set timezone = 'Pacific/Kiritimati'"); // UTC+14
    const c = await newCard();
    await visit(c.id);
    const day = await db.query("select visited_on = (now() at time zone 'Pacific/Kiritimati')::date ok from public.visits");
    expect(day.rows).toEqual([{ ok: true }]);
  });

  it("V4: five wrong PINs lock it, but not for the owner, and a new PIN opens it", async () => {
    await owner.client.rpc("set_owner_pin", { p_shop_id: shop, p_pin: "1234" });
    const c = await newCard();
    await visit(c.id);
    const ask = (p_pin: string) => visit(c.id, { p_reason: "Correcting a mistake", p_pin });
    await Promise.all(["1", "2", "3", "4", "5"].map(ask));
    expect((await ask("1234")).status).toBe("pin_locked");
    expect((await visit(c.id, { p_reason: "Correcting a mistake" }, owner)).status).toBe("stamped");
    await owner.client.rpc("set_owner_pin", { p_shop_id: shop, p_pin: "4321" });
    expect((await ask("4321")).status).toBe("stamped");
  });

  it("V5: a card of another shop looks the same as no card, and cannot be used", async () => {
    const other = await user({ email: "b@example.com" });
    const otherShop = await newShop(other, "Other");
    await offer(other, otherShop);
    await join(otherShop, { contact: PHONE });
    const theirs = await cardOf(PHONE);
    for (const p_code of [theirs.scan_code, "nope"]) {
      expect((await barber.client.rpc("open_card", { p_shop_id: shop, p_code })).data).toBeNull();
    }
    expect((await barber.client.rpc("open_card", { p_shop_id: otherShop, p_code: theirs.scan_code })).error?.message).toBe("not_allowed");
    await expect(visit(theirs.id)).rejects.toMatchObject({ message: "not_allowed" });
    // Another shop's service does not work on our card either.
    const { Haircut } = await services(other, otherShop);
    await db.query("delete from auth.users where phone = $1", [PHONE.slice(1)]);
    await expect(visit((await newCard("+353850000021")).id, { p_service_id: Haircut })).rejects.toMatchObject({ message: "not_allowed" });
  });

  it("V6: only a full mobile or email finds a card, and searches are logged and limited", async () => {
    const c = await newCard();
    const find = (p_contact: string) => barber.client.rpc("find_card", { p_shop_id: shop, p_contact });
    expect((await find(PHONE)).data).toMatchObject({ id: c.id, name: "Sean" });
    for (const part of ["+35385000002", "020", "%", ""]) expect((await find(part)).data, part).toBeNull();
    const log = await db.query("select details from public.audit_log where action = 'customer.searched'");
    expect(log.rows).toHaveLength(5);
    expect(JSON.stringify(log.rows)).not.toContain("85000");
    await db.query("insert into public.audit_log (shop_id, actor_user_id, actor_name, action) select $1, $2, 'Mark', 'customer.searched' from generate_series(1, 25)", [shop, barber.id]);
    expect((await find(PHONE)).error?.message).toBe("search_limit");
  });

  it("V7: barbers list nothing, and a removed barber can do nothing", async () => {
    const c = await newCard();
    await fill(c.id);
    for (const table of ["customers", "visits", "rewards"]) expect((await barber.client.from(table).select("id")).data, table).toEqual([]);
    for (const table of ["owner_pins", "reward_codes", "attempts"]) expect((await owner.client.from(table).select("shop_id")).error?.code, table).toBe("42501");
    const id = (await db.query("select id from public.shop_members where display_name = 'Mark'")).rows[0].id;
    await owner.client.rpc("remove_member", { p_member_id: id });
    await expect(visit(c.id)).rejects.toMatchObject({ message: "not_allowed" });
  });

  it("O2, O3: a visit from an offline phone counts on its own day, within 3 days", async () => {
    const c = await newCard();
    const ago = (hours: number) => ({ p_visited_at: new Date(Date.now() - hours * 3_600_000).toISOString() });
    expect((await visit(c.id, ago(48))).status).toBe("stamped");
    expect((await visit(c.id, ago(48))).status).toBe("already_today");
    expect((await visit(c.id)).status).toBe("stamped");
    expect((await visit(c.id, ago(73))).status).toBe("too_old");
    const future = await newCard("+353850000021");
    await visit(future.id, ago(-48));
    expect((await db.query("select visited_at <= now() ok from public.visits where card_id = $1", [future.id])).rows).toEqual([{ ok: true }]);
  });
});

describe("rewards", () => {
  it("R1: a full card starts again with the current offer, and keeps the reward it earned", async () => {
    const c = await newCard();
    await offer(owner, shop, 5, "Free beard trim");
    await fill(c.id);
    const { data } = await barber.client.rpc("open_card", { p_shop_id: shop, p_code: c.scan_code });
    expect(data).toMatchObject({ stamps: 0, needed: 5, reward: "Free beard trim", rewards: [{ name: "Free haircut" }] });
    expect((await visitor().rpc("card_page", { p_token: c.view_token }).single()).data).toMatchObject({ rewards: [{ name: "Free haircut", until: null }], stamps: 0 });
  });

  it("R2: the last 3 digits use it once, without a stamp", async () => {
    const c = await newCard();
    const reward = await fill(c.id);
    expect((await redeem(reward, { p_check: "999" })).status).toBe("wrong_check");
    expect((await redeem(reward, {})).status).toBe("wrong_check");
    const p_visit_id = crypto.randomUUID();
    expect(await redeem(reward, { p_check: "020", p_visit_id })).toMatchObject({ status: "used", card: { stamps: 0, rewards: [], stampedToday: false } });
    expect((await redeem(reward, { p_check: "020", p_visit_id })).status).toBe("used"); // the same tap, sent again
    expect(await redeem(reward, { p_check: "020" })).toMatchObject({ status: "already_used", by: "Mark" });
    expect((await visits()).at(-1)).toMatchObject({ kind: "reward", amount_cents: 0, stamped: false, service_name: "Free haircut" });
  });

  it("R5: two phones at once, one use", async () => {
    const c = await newCard();
    const reward = await fill(c.id);
    const race = await Promise.all([redeem(reward, { p_check: "020" }), redeem(reward, { p_check: "020" }, owner)]);
    expect(race.map((r) => r.status).sort()).toEqual(["already_used", "used"]);
  });

  it("R4, R6: after five wrong tries only the owner can approve", async () => {
    await owner.client.rpc("set_owner_pin", { p_shop_id: shop, p_pin: "1234" });
    const c = await newCard();
    const reward = await fill(c.id);
    for (let i = 0; i < 5; i++) await redeem(reward, { p_check: "999" });
    expect((await redeem(reward, { p_check: "020" })).status).toBe("check_locked");
    expect((await redeem(reward, { p_reason: "Knows the customer", p_pin: "0000" })).status).toBe("wrong_pin");
    expect((await redeem(reward, { p_reason: "Knows the customer", p_pin: "1234" })).status).toBe("used");
    const log = await db.query("select details from public.audit_log where action = 'reward.used_by_owner'");
    expect(log.rows).toMatchObject([{ details: { reason: "Knows the customer" } }]);
  });
});

describe("reward codes by email", () => {
  const mail: { auth?: string; to: string[]; text: string; subject: string }[] = [];
  let server: Server;
  beforeAll(async () => {
    server = createServer((req, res) => {
      let body = "";
      req.on("data", (part) => (body += part)).on("end", () => {
        mail.push({ auth: req.headers.authorization, ...JSON.parse(body) });
        res.end("{}");
      });
    });
    const port = await new Promise<number>((done) => server.listen(0, "0.0.0.0", () => done((server.address() as { port: number }).port)));
    await db.query("select vault.create_secret($1, 'email_api_url')", [`http://host.docker.internal:${port}/emails`]);
  });
  const noKey = () => db.query("delete from vault.secrets where name = 'resend_api_key'");
  afterAll(async () => {
    server.close();
    await db.query("delete from vault.secrets where name in ('resend_api_key', 'email_api_url')");
  });
  beforeEach(async () => {
    mail.length = 0;
    await noKey();
  });

  const send = async (reward: string) => (await barber.client.rpc("send_reward_code", { p_reward_id: reward })).data as Reply;
  const code = async (n: number) => {
    await expect.poll(() => mail.length, { timeout: 8000 }).toBe(n);
    return mail[n - 1]!.text.match(/\b\d{4}\b/)![0];
  };

  it("R3, R4: the newest code works once, and staff never see it", async () => {
    const c = await newCard("eve@example.com");
    const reward = await fill(c.id);
    expect(await send(reward)).toEqual({ status: "email_off" });
    await db.query("select vault.create_secret('test-key', 'resend_api_key')");
    expect((await redeem(reward, { p_check: "020" })).status).toBe("wrong_check");
    expect(await send(reward)).toEqual({ status: "sent", to: "e•••@example.com" });
    const first = await code(1);
    expect(mail[0]).toMatchObject({ auth: "Bearer test-key", to: ["eve@example.com"], subject: "Your reward code for Royal Barber" });
    await send(reward);
    const second = await code(2);
    if (first !== second) expect((await redeem(reward, { p_check: first })).status).toBe("wrong_check");
    await db.query("update public.reward_codes set expires_at = now()");
    expect((await redeem(reward, { p_check: second })).status).toBe("wrong_check");
    await db.query("update public.reward_codes set expires_at = now() + interval '1 minute'");
    expect((await redeem(reward, { p_check: second })).status).toBe("used");
    expect((await db.query("select * from public.reward_codes")).rows).toEqual([]);
  });

  it("R3: at most five a day, and never for a customer with a mobile", async () => {
    await db.query("select vault.create_secret('test-key', 'resend_api_key')");
    const c = await newCard("eve@example.com");
    const reward = await fill(c.id);
    for (let i = 0; i < 5; i++) expect((await send(reward)).status).toBe("sent");
    expect((await send(reward)).status).toBe("code_limit");
    const byPhone = await fill((await newCard()).id);
    expect((await barber.client.rpc("send_reward_code", { p_reward_id: byPhone })).error?.message).toBe("not_allowed");
  });
});

describe("reversing", () => {
  const reverse = (p_visit_id: string, more = {}, who = owner) => who.client.rpc("reverse_visit", { p_visit_id, p_reason: "Money returned", ...more });

  it("X1: the owner takes a stamp back once, and the visit stays marked", async () => {
    const c = await newCard();
    await visit(c.id);
    const [v] = await visits();
    expect((await reverse(v.id, {}, barber)).error?.message).toBe("not_allowed");
    expect((await reverse(v.id)).data).toBe("reversed");
    expect((await reverse(v.id)).data).toBe("reversed");
    expect((await cardOf(PHONE)).stamps).toBe(0);
    expect(await visits()).toMatchObject([{ reversed_by: "Owner", reverse_reason: "Money returned" }]);
    expect((await visitor().rpc("card_visits", { p_token: c.view_token })).data).toEqual([]);
    expect((await visit(c.id)).status).toBe("stamped"); // today is free again
  });

  it("X2: an unused reward goes back to one stamp short, on its own terms", async () => {
    const c = await newCard();
    await offer(owner, shop, 5, "Free beard trim");
    await fill(c.id);
    const last = (await visits()).at(-1);
    expect((await reverse(last.id)).data).toBe("reversed");
    const { data } = await barber.client.rpc("open_card", { p_shop_id: shop, p_code: c.scan_code });
    expect(data).toMatchObject({ stamps: 2, needed: 3, reward: "Free haircut", rewards: [] });
  });

  it("X3, X4: a used reward warns first and never goes below 0, and can itself be given back", async () => {
    const c = await newCard();
    const reward = await fill(c.id);
    await redeem(reward, { p_check: "020" });
    const all = await visits();
    const paid = all.find((v) => v.kind === "paid");
    expect((await reverse(paid.id)).data).toBe("reward_used");
    expect((await visits()).some((v) => v.reversed_at)).toBe(false);
    expect((await reverse(paid.id, { p_anyway: true })).data).toBe("reversed");
    expect((await cardOf(PHONE)).stamps).toBe(0);
    expect((await reverse(all.find((v) => v.kind === "reward").id)).data).toBe("reversed");
    expect((await redeem(reward, { p_check: "020" })).status).toBe("used");
  });
});

it("D4: deleting a customer keeps the visits without a name", async () => {
  const c = await newCard();
  await fill(c.id);
  const { error } = await (await codeAccount({ phone: PHONE.slice(1) })).client.rpc("delete_customer", { p_token: c.view_token });
  expect(error).toBeNull();
  const left = await visits();
  expect(left).toHaveLength(3);
  expect(left.every((v) => v.customer_id === null && v.card_id === null && v.amount_cents === 2200)).toBe(true);
  expect((await db.query("select 1 from public.rewards")).rows).toEqual([]);
  expect((await owner.client.rpc("reverse_visit", { p_visit_id: left[0].id, p_reason: "x" })).data).toBe("reversed");
});
