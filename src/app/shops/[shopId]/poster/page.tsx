import Link from "next/link";
import { redirect } from "next/navigation";
import { qrImage } from "@/components/loyalty-card";
import { CopyField } from "@/components/staff";
import { Screen, TopBar } from "@/components/ui";
import { requireMember } from "@/lib/access";
import { joinLink } from "@/lib/customer";
import { t } from "@/messages/en";

export default async function Poster({ params, searchParams }: PageProps<"/shops/[shopId]/poster">) {
  const { client, shop } = await requireMember((await params).shopId, "owner");
  if (!shop.published_at) redirect(`/shops/${shop.id}`);
  const fresh = "live" in (await searchParams);
  const [code, customers] = await Promise.all([
    client.from("shops").select("join_code").eq("id", shop.id).single(),
    client.from("customers").select("id", { count: "exact", head: true }).eq("shop_id", shop.id),
  ]);
  for (const { error } of [code, customers]) if (error) throw error;
  const link = joinLink(code.data!.join_code);
  return (
    <>
      <TopBar title={t.poster.title} back={fresh ? undefined : `/shops/${shop.id}`} />
      <Screen>
        {fresh && <h2 className="text-2xl font-bold">{t.poster.live}</h2>}
        <section className="card flex flex-col items-center gap-3 text-center">
          <img src={qrImage(link)} alt={t.poster.qr} width={220} height={220} />
          <p className="font-semibold">{t.poster.joined(customers.count ?? 0)}</p>
        </section>
        <p>{t.poster.print}</p>
        <a className="btn" href={`/shops/${shop.id}/poster/pdf`} download>
          {t.poster.download}
        </a>
        <div className="card">
          <CopyField label={t.poster.link} value={link} />
        </div>
        {fresh && (
          <Link className="btn btn-plain" href={`/shops/${shop.id}`}>
            {t.poster.home}
          </Link>
        )}
      </Screen>
    </>
  );
}
