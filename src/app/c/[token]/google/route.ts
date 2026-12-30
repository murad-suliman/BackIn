import { NextResponse } from "next/server";
import { walletCard } from "@/lib/customer";
import { env } from "@/lib/env";
import { guest } from "@/lib/supabase";
import { googleConfig } from "@/lib/wallet/config";
import { googleSaveLink } from "@/lib/wallet/google";

export async function GET(_: Request, { params }: RouteContext<"/c/[token]/google">) {
  const { token } = await params;
  const config = googleConfig();
  const card = config && (await walletCard(token));
  if (!card) return new Response(null, { status: 404 });
  try {
    const link = await googleSaveLink(config, card, token);
    const { error } = await guest().rpc("saved_to_google", { p_token: token });
    if (error) throw error;
    return NextResponse.redirect(link, 303);
  } catch (error) {
    console.error("wallet", (error as Error).message);
    return NextResponse.redirect(`${env().APP_URL}/c/${token}?wallet=failed`, 303);
  }
}
