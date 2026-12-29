import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { execFileSync } from "node:child_process";
import { Client } from "pg";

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
export const db = new Client({ connectionString: env.DB_URL });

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
