import "server-only";
import { cookies } from "next/headers";
import { cache } from "react";
import { env } from "./env";
import { cookieOptions, guest } from "./supabase";

export type JoinPage = { shop_name: string; color: string; stamps_needed: number; reward: string };
export type CardPage = JoinPage & {
  join_code: string;
  name: string;
  stamps: number;
  scan_code: string;
  reminders: boolean;
  /** Day and month, as a date in 2000. */
  birthday: string | null;
  channel: "whatsapp" | "email";
};

export const joinPage = cache(async (code: string) => {
  const { data, error } = await guest().rpc("join_page", { p_code: code }).maybeSingle<JoinPage>();
  if (error) throw error;
  return data;
});

export const cardPage = cache(async (token: string) => {
  const { data, error } = await guest().rpc("card_page", { p_token: token }).maybeSingle<CardPage>();
  if (error) throw error;
  return data;
});

export const joinLink = (code: string) => `${env().APP_URL}/s/${code}`;

/** The phone remembers its card, so scanning the shop's code again offers it at once. Sent only to that shop's page. */
const cookie = (code: string) => ({ ...cookieOptions(), name: `card_${code}`, path: `/s/${code}` });
export const rememberCard = async (code: string, token: string) =>
  void (await cookies()).set({ ...cookie(code), value: token, maxAge: 60 * 60 * 24 * 365 });
export const forgetCard = async (code: string) => void (await cookies()).set({ ...cookie(code), value: "", maxAge: 0 });
export const rememberedCard = async (code: string) => (await cookies()).get(`card_${code}`)?.value;
