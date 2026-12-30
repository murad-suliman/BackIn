import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { execFileSync } from "node:child_process";
import { Pool } from "pg";

// Local stack only. Refuses to run against anything else, because these tests create users and wipe data.
function localEnv(): Record<string, string> {
  const out = execFileSync("npx", ["supabase", "status", "-o", "json"], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  });
  return JSON.parse(out.slice(out.indexOf("{"), out.lastIndexOf("}") + 1));
}
const env = localEnv();
if (!env.API_URL?.startsWith("http://127.0.0.1")) throw new Error("Tests run on the local stack only");

const options = { auth: { persistSession: false, autoRefreshToken: false } };
export const visitor = () => createClient(env.API_URL!, env.PUBLISHABLE_KEY!, options);
export const admin = createClient(env.API_URL!, env.SECRET_KEY!, options);
export const db = new Pool({ connectionString: env.DB_URL, allowExitOnIdle: true });

export type Session = { id: string; client: SupabaseClient; token: string };

/** Creates a confirmed user and signs in through the real Auth server, so the JWT is real. */
export async function user(login: { email: string } | { phone: string }): Promise<Session> {
  const password = crypto.randomUUID();
  const created = await admin.auth.admin.createUser({
    ...login,
    password,
    ...("email" in login ? { email_confirm: true } : { phone_confirm: true }),
  });
  if (created.error) throw created.error;
  const client = visitor();
  const { data, error } = await client.auth.signInWithPassword({ ...login, password });
  if (error) throw error;
  return { id: data.user.id, client, token: data.session.access_token };
}

export async function newShop(owner: Session, name: string): Promise<string> {
  const { data, error } = await owner.client.rpc("create_shop", {
    p_name: name,
    p_address: "1 Main Street, Dublin",
    p_phone: "+35312345678",
    p_owner_phone: "+353850000001",
  });
  if (error) throw error;
  return data as string;
}

export async function invite(owner: Session, shopId: string, name: string, phone: string): Promise<string> {
  const { data, error } = await owner.client.rpc("create_invite", { p_shop_id: shopId, p_name: name, p_phone: phone });
  if (error) throw error;
  return data as string;
}

export async function resetData() {
  await db.query("truncate public.shops, public.platform_admins cascade");
  await db.query("delete from auth.users");
}

/** Publishes without the setup steps, which only tests may do. */
export const openDoors = (shopId: string) => db.query("update public.shops set published_at = coalesce(published_at, now()) where id = $1", [shopId]);

export async function offer(owner: Session, shopId: string, stamps = 5, reward = "Free haircut", months: number | null = null) {
  const { error } = await owner.client.rpc("save_program", { p_shop_id: shopId, p_stamps: stamps, p_reward: reward, p_valid_months: months });
  if (error) throw error;
  await openDoors(shopId);
}

export const joinCode = async (shopId: string): Promise<string> =>
  (await db.query("select join_code from public.shops where id = $1", [shopId])).rows[0].join_code;

type Joining = { name?: string; contact: string; wording?: string; birthday?: string; as?: Session };

/** Joins as the holder of the number or email. The account is marked the way the app marks it. */
export async function join(shopId: string, { name = "Sean Byrne", contact, wording, birthday, as }: Joining) {
  const who = as ?? (await codeAccount(contact.includes("@") ? { email: contact } : { phone: contact.slice(1) }));
  const { data, error } = await who.client.rpc("complete_join", {
    p_code: await joinCode(shopId),
    p_name: name,
    p_contact: contact,
    p_wording: wording ?? null,
    p_wording_version: wording ? "test-1" : null,
    p_birthday: birthday ?? null,
  });
  if (error) throw error;
  return data[0] as { view_token: string; is_new: boolean };
}

export async function codeAccount(login: { email: string } | { phone: string }) {
  const session = await user(login);
  await admin.auth.admin.updateUserById(session.id, { user_metadata: { purpose: "customer" } });
  return session;
}

/** Saves the price list and returns the ID of each service by name. */
export async function services(owner: Session, shopId: string, list: Record<string, number> = { Haircut: 2200, "Skin fade": 2800 }) {
  const { error } = await owner.client.rpc("save_services", {
    p_shop_id: shopId,
    p_services: Object.entries(list).map(([name, price_cents]) => ({ name, price_cents })),
  });
  if (error) throw error;
  const { data } = await owner.client.from("services").select("id, name").eq("shop_id", shopId).is("archived_at", null).order("position");
  return Object.fromEntries(data!.map((s) => [s.name, s.id])) as Record<string, string>;
}

export const REMINDERS = { p_first_on: true, p_first_days: 30, p_first_text: 0, p_second_on: true, p_second_days: 45, p_second_text: 1, p_offer: "20% off" };
