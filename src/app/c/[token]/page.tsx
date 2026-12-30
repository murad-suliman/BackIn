import type { Metadata } from "next";
import Link from "next/link";
import { LoyaltyCard, Unavailable, qrImage } from "@/components/loyalty-card";
import { Screen } from "@/components/ui";
import { Problem } from "@/components/form";
import { WalletButtons } from "@/components/wallet-buttons";
import { AutoRefresh } from "@/components/auto-refresh";
import { cardPage, cardVisits } from "@/lib/customer";
import { showDay } from "@/lib/dates";
import { t } from "@/messages/en";

export async function generateMetadata({ params }: PageProps<"/c/[token]">): Promise<Metadata> {
  return { title: (await cardPage((await params).token))?.shop_name ?? t.app };
}

export default async function Card({ params, searchParams }: PageProps<"/c/[token]">) {
  const { token } = await params;
  const { welcome, wallet } = await searchParams;
  const card = await cardPage(token);
  if (!card) return <Unavailable />;
  const visits = await cardVisits(token);
  const called = card.name.split(" ")[0]!;
  return (
    <Screen>
      <AutoRefresh />
      <h1 className={welcome ? "text-2xl font-bold" : "sr-only"}>
        {welcome === "new" ? t.card.ready(called) : welcome ? t.card.back(called) : card.shop_name}
      </h1>
      <LoyaltyCard name={card.shop_name} color={card.color} logo={card.logo} stamps={card.stamps} needed={card.stamps_needed} reward={card.reward} />
      {card.rewards.map((reward, i) => (
        <section key={i} className="card border-2 border-navy">
          <h2 className="font-semibold">{t.card.rewardReady(reward.name)}</h2>
          {reward.until && <p className="font-semibold">{t.card.until(showDay(reward.until))}</p>}
          <p>{t.card.tell}</p>
        </section>
      ))}
      <section className="card flex flex-col items-center gap-2">
        <img src={qrImage(card.scan_code)} alt={t.card.code} width={200} height={200} />
        <p>{t.card.show}</p>
      </section>
      <Problem>{wallet === "failed" ? t.wallet.failed : undefined}</Problem>
      <WalletButtons token={token} />
      {welcome && <p>{t.card.keep}</p>}
      <section className="card flex flex-col gap-2">
        <h2 className="font-semibold">{t.card.visits}</h2>
        {visits.length ? (
          <ul className="divide-y divide-line">
            {visits.map((v) => (
              <li key={v.id} className="flex min-h-11 items-center justify-between gap-3">
                <span>{v.free ? `${t.card.free}: ${v.service}` : v.service}</span>
                <span className="shrink-0 text-sm text-muted">{showDay(v.visited_on)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p>{t.card.noVisits}</p>
        )}
      </section>
      <Link className="btn btn-plain" href={`/c/${token}/privacy`}>
        {t.card.privacy}
      </Link>
    </Screen>
  );
}
