import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Reminders, Service, Step } from "./setup";

export type Program = { stamps_needed: number; reward: string; valid_months: number | null };

/** What the owner has saved so far. */
export async function shopSetup(client: SupabaseClient, shopId: string) {
  const [services, program, reminders] = await Promise.all([
    client.from("services").select("name, price_cents").eq("shop_id", shopId).is("archived_at", null).order("position").returns<Service[]>(),
    client.from("programs").select("stamps_needed, reward, valid_months").eq("shop_id", shopId).order("version", { ascending: false }).limit(1).maybeSingle<Program>(),
    client.from("reminder_settings").select("first_on, first_days, first_text, second_on, second_days, second_text, offer").eq("shop_id", shopId).maybeSingle<Reminders>(),
  ]);
  for (const { error } of [services, program, reminders]) if (error) throw error;
  const missing: Step = !services.data!.length ? "services" : !program.data ? "look" : !reminders.data ? "reminders" : "publish";
  return { services: services.data!, program: program.data, reminders: reminders.data, missing };
}
