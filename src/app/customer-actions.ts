"use server";
import type { AuthError, PostgrestError } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { cardPage, forgetCard, joinPage, rememberCard } from "@/lib/customer";
import { parsePhone, showPhone } from "@/lib/phone";
import { guest } from "@/lib/supabase";
import { t } from "@/messages/en";
import type { FormState } from "./actions";

/** What the join form holds. It travels through the browser, so it is checked again with the code. */
export type Joining = { name: string; mobile: string; email: string | null; agreed: boolean };
export type JoinState = { error?: string; values?: Joining; sentTo?: string };

const text = (form: FormData, key: string) => String(form.get(key) ?? "").trim();

function failed(error: AuthError | PostgrestError) {
  if (error.message === "code_limit") return t.errors.code_limit;
  if ("status" in error && error.status === 429) return t.errors.wait;
  console.error("customer", error.code);
  return t.errors.generic;
}

function check(values: Joining) {
  if (!z.string().min(1).max(80).safeParse(values.name).success) return { error: t.errors.name };
  const phone = parsePhone(values.mobile, { mobile: true });
  if (!phone) return { error: t.errors.mobile };
  const email = values.email?.toLowerCase() ?? null;
  if (email !== null && !z.email().max(254).safeParse(email).success) return { error: t.errors.email };
  return { phone, email };
}

/** Supabase needs an account to check a code. The mark lets the database delete it as soon as the code is used. */
const sendCode = (to: { phone: string; email: string | null }) => {
  const data = { purpose: "customer" };
  return guest().auth.signInWithOtp(
    to.email ? { email: to.email, options: { data } } : { phone: to.phone, options: { data, channel: "whatsapp" } },
  );
};

/** Returns a client that acts as the person who just proved they hold the number or email. */
async function confirm(contact: string, form: FormData) {
  const client = guest();
  const token = text(form, "code").replace(/\D/g, "");
  const { error } = await client.auth.verifyOtp(
    contact.includes("@") ? { email: contact, token, type: "email" } : { phone: contact, token, type: "sms" },
  );
  return error ? { error: error.status === 429 ? t.errors.wait : t.errors.code } : { client };
}

export async function requestCard(code: string, _: JoinState, form: FormData): Promise<JoinState> {
  const values: Joining = {
    name: text(form, "name"),
    mobile: text(form, "mobile"),
    email: form.has("email") ? text(form, "email") : null,
    agreed: form.has("agreed"),
  };
  const checked = check(values);
  if (checked.error !== undefined) return { error: checked.error, values };
  const asked = await guest().rpc("request_join", { p_code: code, p_contact: checked.email ?? checked.phone });
  if (asked.error) return { error: failed(asked.error), values };
  const { error } = await sendCode(checked);
  if (error) return { error: failed(error), values };
  return { values, sentTo: checked.email ?? showPhone(checked.phone) };
}

export async function getCard(code: string, values: Joining, _: FormState, form: FormData): Promise<FormState> {
  const checked = check(values);
  const shop = await joinPage(code);
  if (checked.error !== undefined || !shop) return { error: t.errors.generic };
  const { client, error } = await confirm(checked.email ?? checked.phone, form);
  if (!client) return { error };
  const joined = await client
    .rpc("complete_join", {
      p_code: code,
      p_first_name: values.name,
      p_phone: checked.phone,
      p_email: checked.email,
      p_wording: values.agreed === true ? t.customer.consent(shop.shop_name) : null,
      p_wording_version: values.agreed === true ? t.customer.consentVersion : null,
    })
    .single<{ view_token: string; is_new: boolean }>();
  if (joined.error) return { error: failed(joined.error) };
  await rememberCard(code, joined.data.view_token);
  redirect(`/c/${joined.data.view_token}?welcome=${joined.data.is_new ? "new" : "back"}`);
}

export async function setReminders(token: string, on: boolean, _: FormState): Promise<FormState> {
  const card = await cardPage(token);
  if (!card) return { error: t.errors.generic };
  const { error } = await guest().rpc("set_reminders", {
    p_token: token,
    p_on: on,
    p_wording: t.customer.consent(card.shop_name),
    p_wording_version: t.customer.consentVersion,
  });
  if (error) return { error: failed(error) };
  revalidatePath(`/c/${token}`, "layout");
  return { ok: true };
}

export async function requestDelete(token: string, _: JoinState): Promise<JoinState> {
  const { data: contact, error } = await guest().rpc("request_delete", { p_token: token });
  if (error) return { error: failed(error) };
  const isEmail = contact.includes("@");
  const sent = await sendCode({ phone: contact, email: isEmail ? contact : null });
  return sent.error ? { error: failed(sent.error) } : { sentTo: contact };
}

export async function deleteData(token: string, contact: string, _: FormState, form: FormData): Promise<FormState> {
  const card = await cardPage(token);
  const { client, error } = await confirm(contact, form);
  if (!client) return { error };
  const removed = await client.rpc("delete_customer", { p_token: token });
  if (removed.error) return { error: failed(removed.error) };
  if (card) await forgetCard(card.join_code);
  redirect("/goodbye");
}
