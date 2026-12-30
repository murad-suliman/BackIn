import "server-only";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { supabase } from "./supabase";

export type Role = "owner" | "barber";
export type ShopRow = { id: string; name: string; address: string; phone: string; color: string; logo_id: string | null; published_at: string | null };

export async function requireUser() {
  const client = await supabase();
  const { data } = await client.auth.getClaims();
  if (!data) redirect("/login");
  return { client, claims: data.claims, userId: data.claims.sub };
}

/** Answers "not found" for a shop the user has no access to, so the page never confirms that it exists. */
export async function requireMember(shopId: string, role?: Role) {
  const { client, userId } = await requireUser();
  if (!z.uuid().safeParse(shopId).success) notFound();
  const { data, error } = await client
    .from("shop_members")
    .select("role, shops(id, name, address, phone, color, logo_id, published_at)")
    .eq("shop_id", shopId)
    .eq("user_id", userId)
    .is("removed_at", null)
    .maybeSingle();
  if (error) throw error;
  const shop = data?.shops as unknown as ShopRow | null | undefined;
  if (!data || !shop || (role && data.role !== role)) notFound();
  return { client, shop, role: data.role as Role, userId };
}
