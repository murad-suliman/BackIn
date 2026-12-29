import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { db, invite, newShop, resetData, user, visitor, type Session } from "./helpers";

let owner: Session, shop: string;
beforeAll(() => db.connect().then(() => undefined));
afterAll(() => db.end());
beforeEach(async () => {
  await resetData();
  owner = await user({ email: "owner@example.com" });
  shop = await newShop(owner, "Royal Barber");
});

describe("shops", () => {
  it("S1: a new shop is Irish by default", async () => {
    const { data } = await owner.client.from("shops").select("name, country, currency, timezone, locale").single();
    expect(data).toEqual({ name: "Royal Barber", country: "IE", currency: "EUR", timezone: "Europe/Dublin", locale: "en" });
  });

  it("S2: submitting twice at once creates one shop", async () => {
    const other = await user({ email: "double@example.com" });
    const [x, y] = await Promise.all([newShop(other, "Twice"), newShop(other, "Twice")]);
    expect(x).toBe(y);
    expect((await db.query("select count(*)::int n from public.shops where name = 'Twice'")).rows[0].n).toBe(1);
  });

  it("S3: a phone account cannot create a shop", async () => {
    const barber = await user({ phone: "353850000010" });
    await expect(newShop(barber, "Nope")).rejects.toMatchObject({ message: "not_allowed" });
  });

  it("rejects blank names and malformed phone numbers", async () => {
    const call = (p_name: string, p_phone: string) =>
      owner.client.rpc("update_shop", { p_shop_id: shop, p_name, p_address: "x", p_phone });
    expect((await call("   ", "+35312345678")).error?.code).toBe("23514");
    expect((await call("Ok", "0851234567")).error?.code).toBe("23514");
  });
});

describe("invites", () => {
  const phone = "353850000010";
  const accept = (s: Session, token: string) => s.client.rpc("accept_invite", { p_token: token });

  it("I1: the invited number joins as a barber, and repeating it is harmless", async () => {
    const token = await invite(owner, shop, "Yazan", "+" + phone);
    const barber = await user({ phone });
    expect((await accept(barber, token)).data).toBe(shop);
    expect((await accept(barber, token)).data).toBe(shop);
    const { data } = await barber.client.from("shop_members").select("role, display_name");
    expect(data).toEqual([{ role: "barber", display_name: "Yazan" }]);
  });

  it("I2: another number, or an email account, cannot use the link", async () => {
    const token = await invite(owner, shop, "Yazan", "+" + phone);
    for (const other of [await user({ phone: "353850000011" }), await user({ email: "x@example.com" })]) {
      expect((await accept(other, token)).error?.message).toBe("invite_invalid");
      expect((await other.client.from("shops").select("id")).data).toEqual([]);
    }
  });

  it("I3: expired, cancelled, replaced and unknown invites are rejected", async () => {
    const barber = await user({ phone });
    const expired = await invite(owner, shop, "Yazan", "+" + phone);
    await db.query("update public.shop_invites set expires_at = now() - interval '1 second'");
    const replaced = await invite(owner, shop, "Yazan", "+" + phone);
    const cancelled = await invite(owner, shop, "Yazan", "+" + phone);
    const pending = (await owner.client.from("shop_invites").select("id").is("cancelled_at", null).is("accepted_at", null)).data!;
    expect(pending).toHaveLength(1);
    expect((await owner.client.rpc("cancel_invite", { p_invite_id: pending[0]!.id })).error).toBeNull();
    for (const token of [expired, replaced, cancelled, crypto.randomUUID(), "nonsense"]) {
      expect((await accept(barber, token)).error?.message).toBe("invite_invalid");
      expect((await visitor().rpc("invite_preview", { p_token: token })).data).toEqual([]);
    }
  });

  it("I3: an invite accepted before removal cannot be used to come back", async () => {
    const token = await invite(owner, shop, "Yazan", "+" + phone);
    const barber = await user({ phone });
    await accept(barber, token);
    const member = (await barber.client.from("shop_members").select("id").single()).data!.id;
    await owner.client.rpc("remove_member", { p_member_id: member });
    expect((await accept(barber, token)).error?.message).toBe("invite_invalid");
    // A fresh invite does work.
    expect((await accept(barber, await invite(owner, shop, "Yazan", "+" + phone))).data).toBe(shop);
  });

  it("I4: limits staff per shop and invites per day", async () => {
    for (let i = 10; i < 20; i++) await invite(owner, shop, "B" + i, "+3538500000" + i);
    await expect(invite(owner, shop, "Eleventh", "+353850000030")).rejects.toMatchObject({ message: "staff_limit" });
    for (let i = 10; i < 20; i++) await invite(owner, shop, "B" + i, "+3538500000" + i);
    await expect(invite(owner, shop, "B10", "+353850000010")).rejects.toMatchObject({ message: "invite_limit" });
  });

  it("A4: only an invited number can create a phone account", async () => {
    const otp = (p: string) => visitor().auth.signInWithOtp({ phone: "+" + p });
    expect((await otp("353850000002")).error?.message).toMatch(/invite/i);
    expect((await db.query("select 1 from auth.users where phone is not null and phone <> ''")).rows).toEqual([]);
    const token = await invite(owner, shop, "Yazan", "+353850000002");
    expect((await otp("353850000002")).error).toBeNull();
    const client = visitor();
    const { data, error } = await client.auth.verifyOtp({ phone: "+353850000002", token: "123456", type: "sms" });
    expect(error).toBeNull();
    expect((await client.rpc("accept_invite", { p_token: token })).data).toBe(shop);
    expect(data.user?.phone).toBe("353850000002");
  });
});

describe("removing staff", () => {
  it("M1, M2: access ends on the next request with the same token, and history stays", async () => {
    const barber = await user({ phone: "353850000010" });
    await barber.client.rpc("accept_invite", { p_token: await invite(owner, shop, "Yazan", "+353850000010") });
    expect((await barber.client.from("shops").select("id")).data).toHaveLength(1);
    const member = (await barber.client.from("shop_members").select("id").single()).data!.id;

    expect((await owner.client.rpc("remove_member", { p_member_id: member })).error).toBeNull();

    expect((await barber.client.from("shops").select("id")).data).toEqual([]);
    expect((await barber.client.from("shop_members").select("id")).data).toEqual([]);
    const log = (await owner.client.from("audit_log").select("action, actor_name").order("id")).data!;
    expect(log).toContainEqual({ action: "invite.accepted", actor_name: "Yazan" });
    expect(log.at(-1)!.action).toBe("member.removed");
  });

  it("M3: an owner cannot be removed", async () => {
    const member = (await owner.client.from("shop_members").select("id").single()).data!.id;
    expect((await owner.client.rpc("remove_member", { p_member_id: member })).error?.message).toBe("not_allowed");
  });
});
