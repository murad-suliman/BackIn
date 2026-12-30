import { beforeAll, describe, expect, it } from "vitest";
import { admin, db, invite, join, newShop, offer, REMINDERS, resetData, services, user, visitor, type Session } from "./helpers";

const TABLES = ["shops", "shop_members", "shop_invites", "customers", "programs", "cards", "consents", "code_requests", "services", "visits", "rewards", "owner_pins", "reward_codes", "attempts", "wallet_passes", "shop_logos", "reminder_settings", "agreements", "audit_log", "platform_admins"] as const;
const COLUMNS: Record<(typeof TABLES)[number], string> = {
  shops: "id",
  shop_members: "id, shop_id",
  shop_invites: "id, shop_id",
  customers: "id, shop_id",
  programs: "id, shop_id",
  cards: "id, shop_id",
  consents: "id, shop_id",
  code_requests: "id, shop_id",
  services: "id, shop_id",
  visits: "id, shop_id",
  rewards: "id, shop_id",
  owner_pins: "shop_id",
  reward_codes: "shop_id",
  attempts: "id, shop_id",
  wallet_passes: "shop_id",
  shop_logos: "id, shop_id",
  reminder_settings: "shop_id",
  agreements: "id, shop_id",
  audit_log: "id, shop_id",
  platform_admins: "user_id",
};

let a: Session, b: Session, barber: Session, platform: Session;
let shopA: string, shopB: string, barberMember: string;

const rows = async (s: Session, table: (typeof TABLES)[number]) => {
  const { data, error } = await s.client.from(table).select(COLUMNS[table]);
  if (error) throw error;
  return data as unknown as Record<string, string>[];
};

beforeAll(async () => {
  await resetData();
  [a, b, platform] = await Promise.all([
    user({ email: "a@example.com" }),
    user({ email: "b@example.com" }),
    user({ email: "platform@example.com" }),
  ]);
  barber = await user({ phone: "353850000010" });
  await db.query("insert into public.platform_admins (user_id) values ($1)", [platform.id]);
  shopA = await newShop(a, "Shop A");
  shopB = await newShop(b, "Shop B");
  const token = await invite(a, shopA, "Yazan", "+353850000010");
  const joined = await barber.client.rpc("accept_invite", { p_token: token });
  if (joined.error) throw joined.error;
  await invite(a, shopA, "Pending A", "+353850000011");
  await invite(b, shopB, "Pending B", "+353850000012");
  // Same person, both shops: two separate customer records.
  await offer(a, shopA);
  await offer(b, shopB);
  for (const shop of [shopA, shopB]) await join(shop, { contact: "+353850000020", wording: "I agree." });
  for (const [owner, shop] of [[a, shopA], [b, shopB]] as const) {
    const { Haircut } = await services(owner, shop);
    const card = (await db.query("select id from public.cards where shop_id = $1", [shop])).rows[0].id;
    for (let i = 0; i < 5; i++) {
      const call = { p_visit_id: crypto.randomUUID(), p_card_id: card, p_service_id: Haircut, p_amount_cents: 2200, p_reason: "test" };
      expect((await owner.client.rpc("record_visit", call)).data.status).toBe("stamped");
    }
  }
  for (const [owner, shop] of [[a, shopA], [b, shopB]] as const) {
    for (const saved of [await owner.client.rpc("save_reminders", { p_shop_id: shop, ...REMINDERS }), await owner.client.rpc("publish_shop", { p_shop_id: shop, p_agreement: "test-1" })]) expect(saved.error).toBeNull();
  }
  barberMember = (await db.query("select id from public.shop_members where user_id = $1", [barber.id])).rows[0].id;
});

describe("tenant isolation", () => {
  it("T1: each owner reads only their own shop", async () => {
    for (const [owner, shop] of [[a, shopA], [b, shopB]] as const) {
      expect((await rows(owner, "shops")).map((r) => r.id)).toEqual([shop]);
      for (const table of ["shop_members", "shop_invites", "customers", "programs", "cards", "consents", "services", "visits", "rewards", "reminder_settings", "agreements", "audit_log"] as const) {
        const found = await rows(owner, table);
        expect(found.length, table).toBeGreaterThan(0);
        expect(new Set(found.map((r) => r.shop_id)), table).toEqual(new Set([shop]));
      }
    }
  });

  it("T2: asking for another shop's rows by ID returns nothing", async () => {
    for (const table of ["shop_members", "shop_invites", "customers", "programs", "cards", "consents", "services", "visits", "rewards", "reminder_settings", "agreements", "audit_log"] as const) {
      const { data, error } = await a.client.from(table).select(COLUMNS[table]).eq("shop_id", shopB);
      expect(error, table).toBeNull();
      expect(data, table).toEqual([]);
    }
  });

  it("T3: write functions reject another shop's IDs and change nothing", async () => {
    const snapshot = async () =>
      (
        await db.query(
          `select (select jsonb_agg(to_jsonb(s)) from public.shops s where id = $1) shops,
                  (select jsonb_agg(to_jsonb(m) order by id) from public.shop_members m where shop_id = $1) members,
                  (select jsonb_agg(to_jsonb(i) order by id) from public.shop_invites i where shop_id = $1) invites,
                  (select jsonb_agg(to_jsonb(v) order by id) from public.visits v where shop_id = $1) visits,
                  (select jsonb_agg(to_jsonb(r) order by id) from public.rewards r where shop_id = $1) rewards,
                  (select count(*) from public.audit_log where shop_id = $1) log`,
          [shopB],
        )
      ).rows[0];
    const before = await snapshot();
    const memberB = before.members[0].id;
    const inviteB = before.invites[0].id;
    const one = async (table: string) => (await db.query(`select id from public.${table} where shop_id = $1 limit 1`, [shopB])).rows[0].id;
    const [cardB, serviceB, rewardB, visitB] = [await one("cards"), await one("services"), await one("rewards"), await one("visits")];
    const calls = [
      a.client.rpc("update_shop", { p_shop_id: shopB, p_name: "Hacked", p_address: "x", p_phone: "+35312345678" }),
      a.client.rpc("create_invite", { p_shop_id: shopB, p_name: "X", p_phone: "+353850000099" }),
      a.client.rpc("remove_member", { p_member_id: memberB }),
      a.client.rpc("cancel_invite", { p_invite_id: inviteB }),
      a.client.rpc("save_services", { p_shop_id: shopB, p_services: [{ name: "Hacked", price_cents: 1 }] }),
      a.client.rpc("set_owner_pin", { p_shop_id: shopB, p_pin: "0000" }),
      a.client.rpc("open_card", { p_shop_id: shopB, p_code: "x" }),
      a.client.rpc("find_card", { p_shop_id: shopB, p_contact: "+353850000020" }),
      a.client.rpc("record_visit", { p_visit_id: crypto.randomUUID(), p_card_id: cardB, p_service_id: serviceB, p_amount_cents: 1 }),
      a.client.rpc("redeem_reward", { p_visit_id: crypto.randomUUID(), p_reward_id: rewardB, p_check: "020" }),
      a.client.rpc("send_reward_code", { p_reward_id: rewardB }),
      a.client.rpc("reverse_visit", { p_visit_id: visitB, p_reason: "x" }),
      a.client.rpc("save_program", { p_shop_id: shopB, p_stamps: 3, p_reward: "Hacked", p_valid_months: null }),
      a.client.rpc("save_look", { p_shop_id: shopB, p_color: "#000000" }),
      a.client.rpc("save_reminders", { p_shop_id: shopB, ...REMINDERS }),
      a.client.rpc("publish_shop", { p_shop_id: shopB, p_agreement: "x" }),
    ];
    for (const call of calls) expect((await call).error?.message).toBe("not_allowed");
    expect(await snapshot()).toEqual(before);
  });

  it("T4: nobody writes to a table directly", async () => {
    for (const who of [a, barber, platform]) {
      for (const table of TABLES) {
        const key = table === "platform_admins" ? "user_id" : ["owner_pins", "reward_codes", "wallet_passes", "reminder_settings"].includes(table) ? "shop_id" : "id";
        const value = ["audit_log", "consents", "code_requests", "attempts", "agreements"].includes(table) ? 1 : shopA;
        const row: Record<string, string> = table === "platform_admins" ? { user_id: who.id } : table === "shops" ? { id: shopA } : { shop_id: shopA };
        expect((await who.client.from(table).insert(row as never)).error?.code, `insert ${table}`).toBe("42501");
        expect((await who.client.from(table).delete().eq(key, value)).error?.code, `delete ${table}`).toBe("42501");
        expect((await who.client.from(table).update(row as never).eq(key, value)).error?.code, `update ${table}`).toBe("42501");
      }
    }
  });

  it("T5: a visitor without an account reads no table and calls no write function", async () => {
    for (const table of TABLES) {
      expect((await visitor().from(table).select(COLUMNS[table])).error?.code, table).toBe("42501");
    }
    for (const [fn, args] of [
      ["create_shop", { p_name: "X", p_address: "Y", p_phone: "+35312345678", p_owner_phone: "+353850000001" }],
      ["update_shop", { p_shop_id: shopA, p_name: "X", p_address: "Y", p_phone: "+35312345678" }],
      ["create_invite", { p_shop_id: shopA, p_name: "X", p_phone: "+353850000099" }],
      ["cancel_invite", { p_invite_id: shopA }],
      ["accept_invite", { p_token: shopA }],
      ["remove_member", { p_member_id: shopA }],
      ["save_program", { p_shop_id: shopA, p_stamps: 5, p_reward: "X", p_valid_months: null }],
      ["save_look", { p_shop_id: shopA, p_color: "#000000" }],
      ["save_reminders", { p_shop_id: shopA, ...REMINDERS }],
      ["publish_shop", { p_shop_id: shopA, p_agreement: "x" }],
      ["complete_join", { p_code: "x", p_name: "X", p_contact: "+353850000099", p_wording: null, p_wording_version: null }],
      ["delete_customer", { p_token: "x" }],
      ["save_services", { p_shop_id: shopA, p_services: [] }],
      ["set_owner_pin", { p_shop_id: shopA, p_pin: "1234" }],
      ["open_card", { p_shop_id: shopA, p_code: "x" }],
      ["find_card", { p_shop_id: shopA, p_contact: "x" }],
      ["record_visit", { p_visit_id: shopA, p_card_id: shopA, p_service_id: shopA, p_amount_cents: 1 }],
      ["redeem_reward", { p_visit_id: shopA, p_reward_id: shopA }],
      ["send_reward_code", { p_reward_id: shopA }],
      ["reverse_visit", { p_visit_id: shopA, p_reason: "x" }],
    ] as const) {
      expect((await visitor().rpc(fn, args)).error?.code, fn).toBe("42501");
    }
  });

  it("T7: every public table has row level security and no write grant, now and in later phases", async () => {
    const open = await db.query(
      `select relname from pg_class where relnamespace = 'public'::regnamespace and relkind in ('r','p') and not relrowsecurity`,
    );
    expect(open.rows).toEqual([]);
    const grants = await db.query(
      `select c.relname, r.rolname, p.priv
         from pg_class c
         cross join (values ('anon'), ('authenticated')) r(rolname)
         cross join (values ('INSERT'), ('UPDATE'), ('DELETE'), ('TRUNCATE')) p(priv)
        where c.relnamespace = 'public'::regnamespace and c.relkind in ('r','p','v','m')
          and has_table_privilege(r.rolname, c.oid, p.priv)`,
    );
    expect(grants.rows).toEqual([]);
    // Views skip row level security unless they are security_invoker.
    const views = await db.query(
      `select relname from pg_class where relnamespace = 'public'::regnamespace and relkind in ('v','m')
          and not coalesce(reloptions::text ilike '%security_invoker=true%', false)`,
    );
    expect(views.rows).toEqual([]);
    // The only functions open to visitors: they need a secret link or the shop's public join code.
    const anon = await db.query(
      `select proname from pg_proc where pronamespace = 'public'::regnamespace and has_function_privilege('anon', oid, 'execute')`,
    );
    expect(anon.rows.map((r) => r.proname).sort()).toEqual(
      ["apple_changed", "apple_register", "apple_unregister", "card_page", "card_visits", "invite_preview", "join_page", "request_delete", "request_join", "saved_to_google", "set_reminders", "shop_logo", "wallet_card"],
    );
    // A definer function without a fixed search_path can be hijacked.
    const loose = await db.query(
      `select proname from pg_proc where pronamespace in ('public'::regnamespace, 'private'::regnamespace)
          and prosecdef and not coalesce(proconfig::text like '%search_path=%', false)`,
    );
    expect(loose.rows).toEqual([]);
  });
});

describe("roles", () => {
  it("R1: a barber sees their shop and own membership, but no customers, invites or log", async () => {
    expect((await rows(barber, "shops")).map((r) => r.id)).toEqual([shopA]);
    expect((await rows(barber, "shop_members")).map((r) => r.id)).toEqual([barberMember]);
    for (const table of ["customers", "cards", "consents", "visits", "rewards", "shop_invites", "audit_log"] as const) {
      expect(await rows(barber, table), table).toEqual([]);
    }
  });

  it("R2: a barber cannot invite, remove or edit", async () => {
    const ownerMember = (await rows(a, "shop_members")).find((r) => r.id !== barberMember)!.id;
    const pending = (await rows(a, "shop_invites"))[0]!.id;
    for (const call of [
      barber.client.rpc("update_shop", { p_shop_id: shopA, p_name: "X", p_address: "x", p_phone: "+35312345678" }),
      barber.client.rpc("create_invite", { p_shop_id: shopA, p_name: "X", p_phone: "+353850000099" }),
      barber.client.rpc("remove_member", { p_member_id: ownerMember }),
      barber.client.rpc("cancel_invite", { p_invite_id: pending }),
    ]) {
      expect((await call).error?.message).toBe("not_allowed");
    }
  });

  it("R4: the platform admin sees every shop but no customers, staff, invites or log", async () => {
    expect(new Set((await rows(platform, "shops")).map((r) => r.id))).toEqual(new Set([shopA, shopB]));
    for (const table of ["customers", "cards", "consents", "shop_members", "shop_invites", "audit_log"] as const) {
      expect(await rows(platform, table), table).toEqual([]);
    }
  });

  it("R5: nobody else sees or joins the platform admins", async () => {
    expect(await rows(a, "platform_admins")).toEqual([]);
    expect((await a.client.from("platform_admins").insert({ user_id: a.id })).error?.code).toBe("42501");
  });

  it("the stored invite secret is never readable", async () => {
    expect((await a.client.from("shop_invites").select("token_hash")).error?.code).toBe("42501");
  });
});

describe("audit log", () => {
  it("L1: records who, what and when, without phone numbers", async () => {
    const { data } = await a.client.from("audit_log").select("action, actor_user_id, actor_name, details, created_at").order("id");
    expect(data!.map((r) => r.action)).toEqual(["shop.created", "invite.created", "invite.accepted", "invite.created", "program.saved", "customer.joined", "services.saved", "visit.recorded", ...Array(4).fill("visit.extra_stamp"), "reminders.saved"]);
    expect(data![0]!.actor_user_id).toBe(a.id);
    expect(data![2]).toMatchObject({ actor_user_id: barber.id, actor_name: "Yazan" });
    expect(data![5]).toMatchObject({ actor_user_id: null, actor_name: "Customer" });
    expect(JSON.stringify(data!.map((r) => r.details))).not.toMatch(/35385/);
  });

  it("L2: even the server key cannot change a log row", async () => {
    const id = (await a.client.from("audit_log").select("id").limit(1)).data![0]!.id;
    expect((await admin.from("audit_log").update({ action: "x" }).eq("id", id)).error).not.toBeNull();
  });
});
