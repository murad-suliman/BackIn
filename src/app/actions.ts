"use server";
import type { AuthError, PostgrestError, SupabaseClient } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/lib/access";
import { env } from "@/lib/env";
import { readCents } from "@/lib/money";
import { parsePhone } from "@/lib/phone";
import { dayLimits, nextStep, readLogo, type Step } from "@/lib/setup";
import { supabase } from "@/lib/supabase";
import { updateWallets } from "@/lib/wallet/update";
import { t } from "@/messages/en";

/** `values` refills the form, because React clears it after every submit. */
export type FormState = { error?: string; values?: Record<string, string>; ok?: boolean };
export type CodeState = FormState & { sentTo?: string };
export type InviteState = FormState & { invite?: { name: string; link: string; whatsapp: string } };

const text = (form: FormData, key: string) => String(form.get(key) ?? "").trim();
const label = z.string().trim().min(1).max(80);
const address = z.string().min(1).max(200);

function authMessage(error: AuthError) {
  if (error.status === 429) return t.errors.wait;
  console.error("auth", error.code, error.status);
  return t.errors.generic;
}

function dbMessage(error: PostgrestError) {
  const known = { already_member: 1, staff_limit: 1, invite_limit: 1, not_ready: 1 };
  if (error.message in known) return t.errors[error.message as keyof typeof known];
  console.error("db", error.code, error.message);
  return t.errors.generic;
}

export async function signUp(_: CodeState, form: FormData): Promise<CodeState> {
  const values = { email: text(form, "email").toLowerCase(), mobile: text(form, "mobile") };
  if (!z.email().safeParse(values.email).success) return { error: t.errors.email, values };
  const mobile = parsePhone(values.mobile, { mobile: true });
  if (!mobile) return { error: t.errors.mobile, values };
  const { error } = await (await supabase()).auth.signInWithOtp({
    email: values.email,
    options: { data: { mobile } }, // read back on the shop form
  });
  return error ? { error: authMessage(error), values } : { sentTo: values.email };
}

export async function signIn(_: CodeState, form: FormData): Promise<CodeState> {
  const values = { identifier: text(form, "identifier") };
  const isEmail = values.identifier.includes("@");
  const to = isEmail
    ? z.email().safeParse(values.identifier.toLowerCase()).data
    : parsePhone(values.identifier, { mobile: true });
  if (!to) return { error: t.errors.identifier, values };
  const options = { shouldCreateUser: false };
  const { error } = await (await supabase()).auth.signInWithOtp(
    isEmail ? { email: to, options } : { phone: to, options: { ...options, channel: "whatsapp" } },
  );
  // An unknown account looks the same as a known one, so nobody can test who uses BackIn.
  if (error && error.code !== "otp_disabled") return { error: authMessage(error), values };
  return { sentTo: to };
}

export async function requestInviteCode(token: string, _: CodeState): Promise<CodeState> {
  const client = await supabase();
  const { data } = await client.rpc("invite_preview", { p_token: token }).maybeSingle<{ phone: string }>();
  if (!data) redirect(`/join/${encodeURIComponent(token)}`); // reload shows "no longer works"
  const { error } = await client.auth.signInWithOtp({ phone: data.phone, options: { channel: "whatsapp" } });
  return error ? { error: authMessage(error) } : { sentTo: data.phone };
}

export async function verifyCode(sentTo: string, inviteToken: string | null, _: FormState, form: FormData): Promise<FormState> {
  const token = text(form, "code").replace(/\D/g, "");
  const client = await supabase();
  const { error } = await client.auth.verifyOtp(
    sentTo.includes("@") ? { email: sentTo, token, type: "email" } : { phone: sentTo, token, type: "sms" },
  );
  if (error) return { error: error.status === 429 ? t.errors.wait : t.errors.code };
  if (inviteToken) {
    const joined = await client.rpc("accept_invite", { p_token: inviteToken });
    if (joined.error) redirect(`/join/${encodeURIComponent(inviteToken)}`);
    redirect(`/shops/${joined.data}`);
  }
  redirect("/go");
}

export async function signOut() {
  await (await supabase()).auth.signOut({ scope: "local" });
  redirect("/login");
}

function readShop(form: FormData) {
  const values = { name: text(form, "name"), address: text(form, "address"), phone: text(form, "phone") };
  const phone = parsePhone(values.phone);
  const error = !label.safeParse(values.name).success
    ? t.errors.name
    : !address.safeParse(values.address).success
      ? t.errors.address
      : !phone
        ? t.errors.phone
        : undefined;
  return { values, error, args: { p_name: values.name, p_address: values.address, p_phone: phone } };
}

export async function createShop(_: FormState, form: FormData): Promise<FormState> {
  const { client } = await requireUser();
  const { args, error, ...shop } = readShop(form);
  const values = { ...shop.values, mobile: text(form, "mobile") };
  if (error) return { error, values };
  const mobile = parsePhone(values.mobile, { mobile: true });
  if (!mobile) return { error: t.errors.mobile, values };
  const created = await client.rpc("create_shop", { ...args, p_owner_phone: mobile });
  if (created.error) return { error: dbMessage(created.error), values };
  redirect(`/shops/${created.data}`);
}

/** During the setup, saving opens the next step. In the settings, it stays on the page. */
async function saved(client: SupabaseClient, shopId: string, step: Step, values?: FormState["values"]): Promise<FormState> {
  revalidatePath(`/shops/${shopId}`, "layout");
  const { data } = await client.from("shops").select("published_at").eq("id", shopId).single();
  if (data && !data.published_at) redirect(`/shops/${shopId}/${nextStep(step)}`);
  return { ok: true, values };
}

// The IDs below come from the browser and are not trusted: the database checks ownership of each one.

export async function updateShop(shopId: string, _: FormState, form: FormData): Promise<FormState> {
  const { client } = await requireUser();
  const { args, error, values } = readShop(form);
  if (error) return { error, values };
  const updated = await client.rpc("update_shop", { p_shop_id: shopId, ...args });
  if (updated.error) return { error: dbMessage(updated.error), values };
  return saved(client, shopId, "details", values);
}

export async function createInvite(shopId: string, _: InviteState, form: FormData): Promise<InviteState> {
  const { client } = await requireUser();
  const values = { name: text(form, "name"), mobile: text(form, "mobile") };
  if (!label.safeParse(values.name).success) return { error: t.errors.name, values };
  const phone = parsePhone(values.mobile, { mobile: true });
  if (!phone) return { error: t.errors.mobile, values };
  const { data: token, error } = await client.rpc("create_invite", { p_shop_id: shopId, p_name: values.name, p_phone: phone });
  if (error) return { error: dbMessage(error), values };
  const { data: shop } = await client.from("shops").select("name").eq("id", shopId).single();
  const link = `${env().APP_URL}/join/${token}`;
  const message = t.staff.message(shop?.name ?? t.app, link);
  revalidatePath(`/shops/${shopId}/staff`);
  return {
    invite: { name: values.name, link, whatsapp: `https://wa.me/${phone.slice(1)}?text=${encodeURIComponent(message)}` },
  };
}

export async function endAccess(kind: "member" | "invite", id: string, _: FormState): Promise<FormState> {
  const { client } = await requireUser();
  const { error } =
    kind === "member"
      ? await client.rpc("remove_member", { p_member_id: id })
      : await client.rpc("cancel_invite", { p_invite_id: id });
  if (error) return { error: dbMessage(error) };
  revalidatePath("/shops/[shopId]/staff", "page");
  return { ok: true };
}

export async function saveLook(shopId: string, _: FormState, form: FormData): Promise<FormState> {
  const { client } = await requireUser();
  const sent = text(form, "logo");
  const logo = sent === "keep" ? null : sent && readLogo(sent);
  if (logo === undefined) return { error: t.errors.logo };
  const { error } = await client.rpc("save_look", { p_shop_id: shopId, p_color: text(form, "color"), p_logo: logo });
  if (error) return { error: dbMessage(error) };
  return saved(client, shopId, "look");
}

export async function saveProgram(shopId: string, _: FormState, form: FormData): Promise<FormState> {
  const { client } = await requireUser();
  const { error } = await client.rpc("save_program", {
    p_shop_id: shopId,
    p_stamps: Number(form.get("stamps")),
    p_reward: text(form, "reward"),
    p_valid_months: Number(form.get("months")) || null,
  });
  if (error) return { error: dbMessage(error) };
  return saved(client, shopId, "reward");
}

const RemindersInput = z
  .object({
    first_on: z.boolean(), first_days: z.int(), first_text: z.int(),
    second_on: z.boolean(), second_days: z.int(), second_text: z.int(),
    offer: z.enum(t.reminders.offers).nullable(),
  })
  .refine((r) => {
    const { first, second } = dayLimits(r);
    return r.first_days >= first[0] && r.first_days <= first[1] && r.second_days >= second[0] && r.second_days <= second[1];
  });

export async function saveReminders(shopId: string, _: FormState, form: FormData): Promise<FormState> {
  const { client } = await requireUser();
  const { data: r } = RemindersInput.safeParse(JSON.parse(text(form, "reminders") || "null"));
  if (!r) return { error: t.errors.generic }; // the page's own buttons cannot send this
  const { error } = await client.rpc("save_reminders", {
    p_shop_id: shopId,
    ...Object.fromEntries(Object.entries(r).map(([key, value]) => [`p_${key}`, value])),
  });
  if (error) return { error: dbMessage(error) };
  return saved(client, shopId, "reminders");
}

export async function publishShop(shopId: string, _: FormState, form: FormData): Promise<FormState> {
  const { client } = await requireUser();
  if (!form.has("agreed")) return { error: t.errors.agree };
  const { error } = await client.rpc("publish_shop", { p_shop_id: shopId, p_agreement: t.agreement.version });
  if (error) return { error: dbMessage(error) };
  revalidatePath(`/shops/${shopId}`, "layout");
  redirect(`/shops/${shopId}/poster?live`);
}

/** Rows without a price are services the shop does not offer. */
export async function saveServices(shopId: string, _: FormState, form: FormData): Promise<FormState> {
  const { client } = await requireUser();
  const prices = form.getAll("price").map(String);
  const rows = form.getAll("name").map((name, i) => ({ name: String(name).trim(), price: prices[i]!.trim() })).filter((r) => r.price);
  const services = rows.map((r) => ({ name: r.name, price_cents: readCents(r.price) }));
  if (services.some((s) => !s.price_cents)) return { error: t.errors.price };
  if (services.some((s) => !label.safeParse(s.name).success)) return { error: t.errors.name };
  if (!services.length || services.length > 20 || new Set(services.map((s) => s.name.toLowerCase())).size < services.length) return { error: t.errors.services };
  const { error } = await client.rpc("save_services", { p_shop_id: shopId, p_services: services });
  if (error) return { error: dbMessage(error) };
  return saved(client, shopId, "services");
}

export async function setOwnerPin(shopId: string, _: FormState, form: FormData): Promise<FormState> {
  const { client } = await requireUser();
  const pin = text(form, "pin");
  if (!/^\d{4}$/.test(pin)) return { error: t.errors.pin };
  const { error } = await client.rpc("set_owner_pin", { p_shop_id: shopId, p_pin: pin });
  if (error) return { error: dbMessage(error) };
  revalidatePath(`/shops/${shopId}/staff`);
  return { ok: true };
}

/** `ask` means the visit earned a reward that was already used, so the owner has to say it twice. */
export async function reverseVisit(visitId: string, _: FormState & { ask?: boolean }, form: FormData): Promise<FormState & { ask?: boolean }> {
  const { client } = await requireUser();
  const reason = text(form, "reason");
  if (!label.safeParse(reason).success) return { error: t.errors.reason };
  const { data, error } = await client.rpc("reverse_visit", { p_visit_id: visitId, p_reason: reason, p_anyway: form.has("anyway") });
  if (error) return { error: dbMessage(error) };
  if (data === "reward_used") return { ask: true };
  updateWallets(client, visitId);
  revalidatePath("/shops/[shopId]/visits", "page");
  return { ok: true };
}
