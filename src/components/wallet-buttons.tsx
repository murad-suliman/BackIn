import { headers } from "next/headers";
import { appleConfig, googleConfig } from "@/lib/wallet/config";
import { t } from "@/messages/en";

/** Plain links, not <Link>: Next.js would load them early, and that would create the card at Google. */
export async function WalletButtons({ token }: { token: string }) {
  const agent = (await headers()).get("user-agent") ?? "";
  const [iphone, android] = [/iPhone|iPad/.test(agent), /Android/.test(agent)];
  const apple = !android && appleConfig();
  const google = !iphone && googleConfig();
  if (!apple && !google) return null;
  const style = "btn bg-black text-white";
  return (
    <div className="flex flex-col gap-3">
      {apple && <a className={style} href={`/c/${token}/apple`}>{t.wallet.apple}</a>}
      {google && <a className={style} href={`/c/${token}/google`}>{t.wallet.google}</a>}
    </div>
  );
}
