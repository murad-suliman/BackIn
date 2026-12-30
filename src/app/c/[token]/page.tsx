import type { Metadata } from "next";
import Link from "next/link";
import { LoyaltyCard, Unavailable, qrImage } from "@/components/loyalty-card";
import { Screen } from "@/components/ui";
import { cardPage } from "@/lib/customer";
import { t } from "@/messages/en";

export async function generateMetadata({ params }: PageProps<"/c/[token]">): Promise<Metadata> {
  return { title: (await cardPage((await params).token))?.shop_name ?? t.app };
}

export default async function Card({ params, searchParams }: PageProps<"/c/[token]">) {
  const { token } = await params;
  const { welcome } = await searchParams;
  const card = await cardPage(token);
  if (!card) return <Unavailable />;
  const called = card.name.split(" ")[0]!;
  return (
    <Screen>
      <h1 className={welcome ? "text-2xl font-bold" : "sr-only"}>
        {welcome === "new" ? t.card.ready(called) : welcome ? t.card.back(called) : card.shop_name}
      </h1>
      <LoyaltyCard name={card.shop_name} color={card.color} stamps={card.stamps} needed={card.stamps_needed} reward={card.reward} />
      <section className="card flex flex-col items-center gap-2">
        <img src={qrImage(card.scan_code)} alt={t.card.code} width={200} height={200} />
        <p>{t.card.show}</p>
      </section>
      {welcome && <p>{t.card.keep}</p>}
      <Link className="btn btn-plain" href={`/c/${token}/privacy`}>
        {t.card.privacy}
      </Link>
    </Screen>
  );
}
