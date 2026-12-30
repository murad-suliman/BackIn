import { beforeEach, describe, expect, it } from "vitest";
import { codeAccount, db, invite, join, joinCode, newShop, offer, resetData, user, visitor, type Session } from "./helpers";

const PHONE = "+353850000020";
let owner: Session, shop: string, code: string;
beforeEach(async () => {
  await resetData();
  owner = await user({ email: "owner@example.com" });
  shop = await newShop(owner, "Royal Barber");
  await offer(owner, shop);
  code = await joinCode(shop);
});

const card = async (token: string) => (await visitor().rpc("card_page", { p_token: token }).maybeSingle<Record<string, unknown>>()).data;
const count = async (table: string) => (await db.query(`select count(*)::int n from ${table}`)).rows[0].n;
const barber = async () => {
  const b = await user({ phone: "353850000010" });
  await b.client.rpc("accept_invite", { p_token: await invite(owner, shop, "Yazan", "+353850000010") });
  return b;
};

describe("the offer", () => {
  it("P1, P2: a change applies to new cards only, and saving the same offer adds no version", async () => {
    const first = await join(shop, { contact: PHONE });
    await offer(owner, shop);
    expect(await count("public.programs")).toBe(1);
    await offer(owner, shop, 8, "Free beard trim");
    const second = await join(shop, { contact: "+353850000021" });
    expect(await card(first.view_token)).toMatchObject({ stamps_needed: 5, reward: "Free haircut" });
    expect(await card(second.view_token)).toMatchObject({ stamps_needed: 8, reward: "Free beard trim" });
    const { data } = await visitor().rpc("join_page", { p_code: code });
    expect(data).toEqual([{ shop_name: "Royal Barber", color: "#12265a", logo: null, stamps_needed: 8, reward: "Free beard trim", valid_months: null }]);
  });

  it("P1: rejects an offer that makes no sense", async () => {
    const save = (p_stamps: number, p_reward: string, p_valid_months: number | null) =>
      owner.client.rpc("save_program", { p_shop_id: shop, p_stamps, p_reward, p_valid_months });
    for (const call of [save(0, "X", null), save(99, "X", null), save(5, "  ", null), save(5, "X", 4)]) {
      expect((await call).error?.code).toBe("23514");
    }
  });

  it("P3: a barber cannot change it", async () => {
    await expect(offer(await barber(), shop, 3)).rejects.toMatchObject({ message: "not_allowed" });
  });

  it("J8: an unknown code, or a shop without an offer, shows nothing and takes nobody", async () => {
    const other = await user({ email: "new@example.com" });
    const empty = await joinCode(await newShop(other, "Not ready"));
    for (const p_code of ["nope", empty]) {
      expect((await visitor().rpc("join_page", { p_code })).data).toEqual([]);
      expect((await visitor().rpc("request_join", { p_code, p_contact: PHONE })).error?.message).toBe("not_available");
    }
    await expect(join((await db.query("select id from public.shops where join_code = $1", [empty])).rows[0].id, { contact: PHONE }))
      .rejects.toMatchObject({ message: "not_available" });
  });
});

describe("joining", () => {
  it("J1, J2, K4: the same number gets the same card back", async () => {
    const first = await join(shop, { contact: PHONE });
    const again = await join(shop, { contact: PHONE, name: "Someone else" });
    expect(first.is_new).toBe(true);
    expect(again).toEqual({ view_token: first.view_token, is_new: false });
    const page = (await card(first.view_token))!;
    expect(page).toMatchObject({ shop_name: "Royal Barber", name: "Sean Byrne", stamps: 0, stamps_needed: 5, reminders: false });
    expect(page.scan_code).not.toBe(first.view_token);
    expect(Object.keys(page)).not.toContain("phone");
    expect(await count("public.cards")).toBe(1);
  });

  it("J3: two shops, two cards", async () => {
    const b = await user({ email: "b@example.com" });
    const shopB = await newShop(b, "Shop B");
    await offer(b, shopB);
    const one = await join(shop, { contact: PHONE });
    const two = await join(shopB, { contact: PHONE });
    expect(two.is_new).toBe(true);
    expect(two.view_token).not.toBe(one.view_token);
    expect((await b.client.from("customers").select("shop_id")).data).toEqual([{ shop_id: shopB }]);
  });

  it("J4, J5: a number and an email are two cards, and each opens only with its own code", async () => {
    const byPhone = await join(shop, { contact: PHONE });
    const byEmail = await join(shop, { name: "Eve Ryan", contact: "eve@example.com" });
    expect(byEmail.is_new).toBe(true);
    expect(byEmail.view_token).not.toBe(byPhone.view_token);
    expect(await join(shop, { contact: "eve@example.com" })).toEqual({ view_token: byEmail.view_token, is_new: false });
    const { data } = await owner.client.from("customers").select("full_name, channel, phone, email").order("created_at");
    expect(data).toEqual([
      { full_name: "Sean Byrne", channel: "whatsapp", phone: PHONE, email: null },
      { full_name: "Eve Ryan", channel: "email", phone: null, email: "eve@example.com" },
    ]);
  });

  it("B1, B2, B3: a birthday is kept from the first join only", async () => {
    const birthday = async () =>
      (await db.query("select full_name, birthday::text from public.customers order by created_at")).rows.map((c) => c.birthday);
    const { view_token } = await join(shop, { contact: PHONE, birthday: "2000-02-29" });
    await join(shop, { contact: PHONE, birthday: "2000-12-30" });
    await join(shop, { contact: "eve@example.com" });
    await join(shop, { contact: "eve@example.com", birthday: "2000-12-30" });
    expect(await birthday()).toEqual(["2000-02-29", null]);
    const { data } = await visitor().rpc("card_page", { p_token: view_token }).single();
    expect(data).toMatchObject({ birthday: "2000-02-29" });
  });

  it("B1, B4: a real year or a date that does not exist is rejected", async () => {
    await expect(join(shop, { contact: PHONE, birthday: "1990-05-01" })).rejects.toMatchObject({ code: "23514" });
    await expect(join(shop, { contact: "eve@example.com", birthday: "2000-02-31" })).rejects.toMatchObject({ code: "22008" });
  });

  it("J6: joining needs the number or email that was confirmed", async () => {
    const other = await codeAccount({ phone: "353850000021" });
    await expect(join(shop, { contact: PHONE, as: other })).rejects.toMatchObject({ message: "not_allowed" });
    await expect(join(shop, { contact: "eve@example.com", as: other })).rejects.toMatchObject({ message: "not_allowed" });
    expect(await count("public.customers")).toBe(0);
  });

  it("J9, D3: staff keep their account, and customers are left with none", async () => {
    const b = await barber();
    await join(shop, { contact: "+353850000010", as: b });
    await join(shop, { contact: "owner@example.com", as: owner });
    expect((await b.client.from("shops").select("id")).data).toEqual([{ id: shop }]);
    await join(shop, { contact: PHONE });
    expect((await db.query("select phone from auth.users where phone = '353850000020'")).rows).toEqual([]);
    expect(await count("auth.users")).toBe(2);
  });

  it("J9: a member of staff is kept even if their account is marked as a customer's", async () => {
    const b = await barber();
    await b.client.auth.updateUser({ data: { purpose: "customer" } });
    await join(shop, { contact: "+353850000010", as: b });
    expect((await b.client.from("shops").select("id")).data).toEqual([{ id: shop }]);
  });

  it("J10: joining twice at once makes one card", async () => {
    const b = await barber();
    const both = await Promise.all([1, 2].map(() => join(shop, { contact: "+353850000010", as: b })));
    expect(both[0]!.view_token).toBe(both[1]!.view_token);
    expect(both.filter((x) => x.is_new)).toHaveLength(1);
    expect(await count("public.customers")).toBe(1);
  });
});

describe("codes", () => {
  const ask = (p_contact: string) => visitor().rpc("request_join", { p_code: code, p_contact });

  it("L3: limits codes per person and per shop", async () => {
    for (let i = 0; i < 5; i++) expect((await ask(PHONE)).error).toBeNull();
    expect((await ask(PHONE)).error?.message).toBe("code_limit");
    expect((await ask("+353850000021")).error).toBeNull();
    await db.query("insert into public.code_requests (shop_id, contact) select $1, 'x' || g from generate_series(1, 94) g", [shop]);
    expect((await ask("+353850000022")).error?.message).toBe("code_limit");
    await db.query("update public.code_requests set created_at = now() - interval '25 hours'");
    expect((await ask(PHONE)).error).toBeNull();
    expect(await count("public.code_requests")).toBe(1);
  });

  it("L4: only a number that just asked can sign up, through the real Auth server on WhatsApp", async () => {
    const send = () => visitor().auth.signInWithOtp({ phone: "+353850000002", options: { channel: "whatsapp", data: { purpose: "customer" } } });
    expect((await send()).error?.message).toMatch(/invite/i);
    await ask("+353850000002");
    await db.query("update public.code_requests set created_at = now() - interval '11 minutes'");
    expect((await send()).error?.message).toMatch(/invite/i);
    await ask("+353850000002");
    expect((await send()).error).toBeNull();
    const client = visitor();
    expect((await client.auth.verifyOtp({ phone: "+353850000002", token: "123456", type: "sms" })).error).toBeNull();
    const { data } = await client.rpc("complete_join", {
      p_code: code, p_name: "Sean Byrne", p_contact: "+353850000002", p_wording: null, p_wording_version: null,
    });
    expect(data).toMatchObject([{ is_new: true }]);
    expect((await db.query("select 1 from auth.users where phone = '353850000002'")).rows).toEqual([]);
  });
});

describe("the card", () => {
  it("K1: an unknown link shows nothing and changes nothing", async () => {
    expect(await card("nope")).toBeNull();
    const args = { p_token: "nope", p_on: true, p_wording: "x", p_wording_version: "1" };
    expect((await visitor().rpc("set_reminders", args)).error?.message).toBe("not_available");
    expect((await visitor().rpc("request_delete", { p_token: "nope" })).error?.message).toBe("not_available");
  });

  it("K2, K3: owners never read the secret link or the personal code, and barbers read no customers", async () => {
    await join(shop, { contact: PHONE, wording: "I agree." });
    expect((await owner.client.from("cards").select("id, stamps")).data).toHaveLength(1);
    for (const column of ["view_token", "scan_code", "*"]) {
      expect((await owner.client.from("cards").select(column)).error?.code, column).toBe("42501");
    }
    const b = await barber();
    for (const table of ["cards", "consents", "customers"]) {
      expect((await b.client.from(table).select("id")).data, table).toEqual([]);
    }
    expect((await b.client.from("code_requests").select("id")).error?.code).toBe("42501");
  });

  it("C1 to C4: consent is recorded, can be stopped with the link, and an empty box changes nothing", async () => {
    const { view_token } = await join(shop, { contact: PHONE });
    expect((await card(view_token))!.reminders).toBe(false);
    expect(await count("public.consents")).toBe(0);

    await join(shop, { contact: PHONE, wording: "I agree to Royal Barber." });
    await join(shop, { contact: PHONE });
    expect((await card(view_token))!.reminders).toBe(true);

    const off = { p_token: view_token, p_on: false, p_wording: "I agree to Royal Barber.", p_wording_version: "test-1" };
    for (let i = 0; i < 2; i++) expect((await visitor().rpc("set_reminders", off)).error).toBeNull();
    expect((await card(view_token))!.reminders).toBe(false);
    const { data } = await owner.client.from("consents").select("agreed, wording, wording_version, contact, method").order("id");
    const proof = { wording: "I agree to Royal Barber.", wording_version: "test-1", contact: PHONE };
    expect(data).toEqual([{ ...proof, agreed: true, method: "join form" }, { ...proof, agreed: false, method: "card page" }]);
  });

  it("D1, D2: deleting needs the code as well as the link, and leaves no name or contact", async () => {
    const { view_token } = await join(shop, { contact: PHONE, wording: "I agree." });
    const stranger = await codeAccount({ phone: "353850000021" });
    const remove = (s: Session) => s.client.rpc("delete_customer", { p_token: view_token });
    expect((await remove(stranger)).error?.message).toBe("not_allowed");
    expect((await remove(owner)).error?.message).toBe("not_allowed");
    expect((await visitor().rpc("request_delete", { p_token: view_token })).data).toBe(PHONE);
    expect((await remove(await codeAccount({ phone: PHONE.slice(1) }))).error).toBeNull();
    expect(await card(view_token)).toBeNull();
    for (const table of ["public.customers", "public.cards", "public.consents", "public.code_requests"]) expect(await count(table), table).toBe(0);
    const log = (await owner.client.from("audit_log").select("actor_name, action, details").order("id")).data!;
    expect(log.at(-1)).toEqual({ actor_name: "Customer", action: "customer.deleted", details: {} });
    expect(JSON.stringify(log)).not.toMatch(/Sean|85000/);
  });
});
