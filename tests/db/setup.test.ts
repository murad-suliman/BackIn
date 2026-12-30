import { beforeEach, describe, expect, it } from "vitest";
import { REMINDERS, db, invite, join, joinCode, newShop, offer, resetData, services, user, visitor, type Session } from "./helpers";

const PHONE = "+353850000020";
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(50)]).toString("base64");
let owner: Session, shop: string;

beforeEach(async () => {
  await resetData();
  owner = await user({ email: "owner@example.com" });
  shop = await newShop(owner, "Royal Barber");
});

const call = async (fn: string, args: object = {}, who = owner) => (await who.client.rpc(fn, { p_shop_id: shop, ...args })).error;
const program = { p_stamps: 3, p_reward: "Free haircut", p_valid_months: 6 };
const publish = (who = owner) => call("publish_shop", { p_agreement: "test-1" }, who);
const joinPage = async () => (await visitor().rpc("join_page", { p_code: await joinCode(shop) })).data;

describe("publishing", () => {
  it("B1, B2: needs services, a reward and a reminder choice, and nobody can join before", async () => {
    expect((await publish())?.message).toBe("not_ready");
    await services(owner, shop);
    expect((await publish())?.message).toBe("not_ready");
    expect(await call("save_program", program)).toBeNull();
    expect((await publish())?.message).toBe("not_ready");
    expect(await call("save_reminders", REMINDERS)).toBeNull();

    expect(await joinPage()).toEqual([]);
    expect((await visitor().rpc("request_join", { p_code: await joinCode(shop), p_contact: PHONE })).error?.message).toBe("not_available");
    await expect(join(shop, { contact: PHONE })).rejects.toMatchObject({ message: "not_available" });

    expect(await publish()).toBeNull();
    expect(await joinPage()).toEqual([{ shop_name: "Royal Barber", color: "#12265a", logo: null, stamps_needed: 3, reward: "Free haircut", valid_months: 6 }]);
  });

  it("B3, B4: keeps who accepted which agreement, once", async () => {
    await services(owner, shop);
    await call("save_program", program);
    await call("save_reminders", REMINDERS);
    expect((await call("publish_shop", { p_agreement: "" }))?.code).toBe("23514");
    expect((await call("publish_shop", { p_agreement: null }))?.code).toBe("23502");
    expect(await joinPage()).toEqual([]);
    expect(await publish()).toBeNull();
    const at = async () => (await db.query("select published_at from public.shops")).rows[0].published_at;
    const first = await at();
    expect(await publish()).toBeNull();
    expect(await at()).toEqual(first);
    const { data } = await owner.client.from("agreements").select("version, accepted_by");
    expect(data).toEqual([{ version: "test-1", accepted_by: owner.id }]);
    const log = await db.query("select count(*)::int n from public.audit_log where action = 'shop.published'");
    expect(log.rows[0].n).toBe(1);
  });

  it("B5: a barber cannot change or publish anything", async () => {
    const barber = await user({ phone: "353850000010" });
    await barber.client.rpc("accept_invite", { p_token: await invite(owner, shop, "Yazan", "+353850000010") });
    for (const [fn, args] of [["save_look", { p_color: "#000000" }], ["save_program", program], ["save_reminders", REMINDERS], ["publish_shop", { p_agreement: "x" }]] as const) {
      expect((await call(fn, args, barber))?.message, fn).toBe("not_allowed");
    }
    for (const table of ["reminder_settings", "agreements"]) expect((await barber.client.from(table).select("shop_id")).data).toEqual([]);
  });
});

describe("look", () => {
  const logo = async () => (await db.query("select logo_id from public.shops")).rows[0].logo_id as string | null;

  it("L2: a new logo gets a new address, the old one stops, and it can be removed", async () => {
    expect(await call("save_look", { p_color: "#0A5C36", p_logo: JPEG })).toBeNull();
    const first = (await logo())!;
    expect((await visitor().rpc("shop_logo", { p_id: first })).data.replace(/\n/g, "")).toBe(JPEG);
    expect(await call("save_look", { p_color: "#0a5c36" })).toBeNull(); // the colour only
    expect(await logo()).toBe(first);
    await call("save_look", { p_color: "#0a5c36", p_logo: JPEG });
    expect(await logo()).not.toBe(first);
    expect((await visitor().rpc("shop_logo", { p_id: first })).data).toBeNull();
    await call("save_look", { p_color: "#0a5c36", p_logo: "" });
    expect(await logo()).toBeNull();
    expect((await db.query("select 1 from public.shop_logos")).rowCount).toBe(0);
  });

  it("L3: refuses other files, big files and bad colours", async () => {
    const big = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(300_000)]).toString("base64");
    for (const p_logo of [Buffer.from("<svg/>").toString("base64"), big]) expect((await call("save_look", { p_color: "#0a5c36", p_logo }))?.code).toBe("23514");
    expect((await call("save_look", { p_color: "red;}" }))?.code).toBe("23514");
    expect(await logo()).toBeNull();
  });
});

describe("rewards that end", () => {
  const earn = async () => {
    const { Haircut } = await services(owner, shop);
    const { view_token } = await join(shop, { contact: PHONE });
    const card = (await db.query("select id from public.cards")).rows[0].id;
    for (let i = 0; i < 3; i++) {
      const { error } = await owner.client.rpc("record_visit", { p_visit_id: crypto.randomUUID(), p_card_id: card, p_service_id: Haircut, p_amount_cents: 2200, p_reason: "test" });
      if (error) throw error;
    }
    const { rows } = await db.query("select id, valid_until = ((now() at time zone 'Europe/Dublin')::date + interval '6 months')::date as right_day, valid_until from public.rewards");
    return { view_token, card, reward: rows[0] };
  };
  const shown = async (view_token: string) => (await visitor().rpc("card_page", { p_token: view_token })).data[0].rewards;
  const redeem = (id: string) => owner.client.rpc("redeem_reward", { p_visit_id: crypto.randomUUID(), p_reward_id: id, p_check: "020" });
  const lastDay = (days: number) => db.query("update public.rewards set valid_until = (now() at time zone 'Europe/Dublin')::date + $1::int", [days]);

  it("G2: works on the last day and not after", async () => {
    await offer(owner, shop, 3, "Free haircut", 6);
    const { view_token, card, reward } = await earn();
    expect(reward.right_day).toBe(true);
    expect(await shown(view_token)).toEqual([{ name: "Free haircut", until: expect.stringMatching(/^\d{4}-\d\d-\d\d$/) }]);

    await lastDay(-1);
    expect(await shown(view_token)).toEqual([]);
    expect((await visitor().rpc("wallet_card", { p_token: view_token })).data.ready).toEqual([]);
    const code = (await db.query("select scan_code from public.cards where id = $1", [card])).rows[0].scan_code;
    expect((await owner.client.rpc("open_card", { p_shop_id: shop, p_code: code })).data).toMatchObject({ rewards: [] });
    expect((await redeem(reward.id)).error?.message).toBe("not_allowed");

    await lastDay(0);
    expect(await shown(view_token)).toHaveLength(1);
    expect((await redeem(reward.id)).data).toMatchObject({ status: "used" });
  });

  it("G3: a later change leaves earned rewards alone", async () => {
    await offer(owner, shop, 3, "Free haircut");
    const { view_token } = await earn();
    await offer(owner, shop, 3, "Free haircut", 3);
    expect(await shown(view_token)).toEqual([{ name: "Free haircut", until: null }]);
    expect((await db.query("select count(*)::int n from public.programs")).rows[0].n).toBe(2);
  });
});

it("M1: reminders keep the limits", async () => {
  for (const wrong of [{ p_first_days: 13 }, { p_second_days: 36 }, { p_second_days: 60 }, { p_first_text: 3 }, { p_offer: " " }]) {
    expect((await call("save_reminders", { ...REMINDERS, ...wrong }))?.code, JSON.stringify(wrong)).toBe("23514");
  }
  expect(await call("save_reminders", REMINDERS)).toBeNull();
  expect(await call("save_reminders", { ...REMINDERS, p_second_on: false, p_offer: null })).toBeNull();
  const { data } = await owner.client.from("reminder_settings").select("second_on, offer");
  expect(data).toEqual([{ second_on: false, offer: null }]);
});
