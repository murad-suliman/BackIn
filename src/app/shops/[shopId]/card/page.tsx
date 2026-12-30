import { qrImage } from "@/components/loyalty-card";
import { OfferForm } from "@/components/offer";
import { CopyField } from "@/components/staff";
import { Screen, TopBar } from "@/components/ui";
import { requireMember } from "@/lib/access";
import { joinLink } from "@/lib/customer";
import { t } from "@/messages/en";

export default async function LoyaltyCardPage({ params }: PageProps<"/shops/[shopId]/card">) {
  const { shopId } = await params;
  const { client, shop } = await requireMember(shopId, "owner");
  const [look, program, customers] = await Promise.all([
    client.from("shops").select("color, join_code").eq("id", shop.id).single(),
    client.from("programs").select("stamps_needed, reward").eq("shop_id", shop.id).order("version", { ascending: false }).limit(1).maybeSingle(),
    client.from("customers").select("id", { count: "exact", head: true }).eq("shop_id", shop.id),
  ]);
  for (const { error } of [look, program, customers]) if (error) throw error;
  const saved = program.data && { stamps: program.data.stamps_needed, reward: program.data.reward, color: look.data!.color };
  const link = joinLink(look.data!.join_code);
  return (
    <>
      <TopBar title={t.home.card} back={`/shops/${shop.id}`} />
      <Screen>
        {saved && (
          <section className="card flex flex-col items-center gap-3 text-center">
            <h2 className="text-lg font-semibold">{t.offer.live}</h2>
            <img src={qrImage(link)} alt={t.offer.qr} width={220} height={220} />
            <p>{t.offer.print}</p>
            <p className="font-semibold">{t.offer.joined(customers.count ?? 0)}</p>
            <a className="btn" href={qrImage(link)} download="backin-qr.svg">
              {t.offer.download}
            </a>
            <div className="w-full text-start">
              <CopyField label={t.offer.link} value={link} />
            </div>
          </section>
        )}
        <OfferForm shop={shop} saved={saved} />
      </Screen>
    </>
  );
}
