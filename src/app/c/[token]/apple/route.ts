import { walletCard } from "@/lib/customer";
import { applePass } from "@/lib/wallet/apple";
import { appleConfig } from "@/lib/wallet/config";

export async function GET(_: Request, { params }: RouteContext<"/c/[token]/apple">) {
  const { token } = await params;
  const config = appleConfig();
  const card = config && (await walletCard(token));
  if (!card) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(await applePass(config, card, token)), {
    headers: { "Content-Type": "application/vnd.apple.pkpass", "Content-Disposition": 'attachment; filename="card.pkpass"', "Cache-Control": "no-store" },
  });
}
