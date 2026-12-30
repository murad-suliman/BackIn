import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { after } from "next/server";
import { pushToIphones } from "./apple";
import { appleConfig, googleConfig, type WalletCard } from "./config";
import { updateGoogle } from "./google";

/** Brings the customer's wallet up to date once the barber has their answer. A failure is logged and changes nothing else. */
export function updateWallets(client: SupabaseClient, visitId: string) {
  const [apple, google] = [appleConfig(), googleConfig()];
  if (!apple && !google) return;
  after(async () => {
    const { data: card, error } = await client.rpc("wallet_after_visit", { p_visit_id: visitId }).returns<WalletCard | null>();
    if (error) return console.error("wallet", error.message);
    if (!card) return; // deleted meanwhile
    const { iphones, google: saved } = card as WalletCard;
    await Promise.all([
      apple && iphones.length > 0 && pushToIphones(apple, iphones),
      google && saved && updateGoogle(google, card as WalletCard).catch((e: Error) => console.error("wallet", e.message)),
    ]);
  });
}

/** After a customer deleted their data. */
export function endGoogleCard(card: WalletCard | null) {
  const google = googleConfig();
  if (google && card?.google) after(() => updateGoogle(google, card, true).catch((e: Error) => console.error("wallet", e.message)));
}
