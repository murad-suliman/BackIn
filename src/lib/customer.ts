import "server-only";
import { cookies } from "next/headers";
import { cache } from "react";
import { env } from "./env";
import { cookieOptions, guest } from "./supabase";
import type { WalletCard } from "./wallet/config";

export type JoinPage = { shop_name: string; color: string; logo: string | null; stamps_needed: number; reward: string; valid_months: number | null };
export type CardPage = JoinPage & {
  join_code: string;
  name: string;
  stamps: number;
  scan_code: string;
  reminders: boolean;
  /** Day and month, as a date in 2000. */
  birthday: string | null;
  rewards: { name: string; until: string | null }[];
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

export async function walletCard(token: string) {
  const { data, error } = await guest().rpc("wallet_card", { p_token: token });
  if (error) throw error;
  return data as WalletCard | null;
}

export type CardVisit = { id: string; visited_on: string; service: string; free: boolean };
export async function cardVisits(token: string) {
  const { data, error } = await guest().rpc("card_visits", { p_token: token });
  if (error) throw error;
  return data as CardVisit[];
}

export const logoPicture = cache(async (id: string) => {
  const { data, error } = await guest().rpc("shop_logo", { p_id: id });
  if (error) throw error;
  return data ? Buffer.from(data as string, "base64") : null;
});
/** For pictures we draw ourselves. */
export async function logoData(id: string | null | undefined) {
  const jpeg = id && (await logoPicture(id));
  return jpeg ? `data:image/jpeg;base64,${jpeg.toString("base64")}` : undefined;
}

export const joinLink = (code: string) => `${env().APP_URL}/s/${code}`;

/** The phone remembers its card, so scanning the shop's code again offers it at once. Sent only to that shop's page. */
const cookie = (code: string) => ({ ...cookieOptions(), name: `card_${code}`, path: `/s/${code}` });
export const rememberCard = async (code: string, token: string) =>
  void (await cookies()).set({ ...cookie(code), value: token, maxAge: 60 * 60 * 24 * 365 });
export const forgetCard = async (code: string) => void (await cookies()).set({ ...cookie(code), value: "", maxAge: 0 });
export const rememberedCard = async (code: string) => (await cookies()).get(`card_${code}`)?.value;
