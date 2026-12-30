import Link from "next/link";
import { DeleteData, Reminders } from "@/components/customer";
import { Unavailable } from "@/components/loyalty-card";
import { Screen, TopBar } from "@/components/ui";
import { cardPage } from "@/lib/customer";
import { t } from "@/messages/en";

export default async function Privacy({ params }: PageProps<"/c/[token]/privacy">) {
  const { token } = await params;
  const card = await cardPage(token);
  if (!card) return <Unavailable />;
  const [, month, day] = card.birthday?.split("-").map(Number) ?? [];
  return (
    <>
      <TopBar title={t.card.privacy} back={`/c/${token}`} />
      <Screen>
        <Reminders token={token} on={card.reminders} wording={t.customer.consent(card.shop_name)} />
        <section className="card flex flex-col gap-2">
          <h2 className="font-semibold">{t.customer.data}</h2>
          <p>{t.customer.dataText(card.shop_name)}</p>
          {day && month && <p>{t.card.birthday(`${day} ${t.customer.months[month - 1]}`)}</p>}
        </section>
        <DeleteData token={token} />
        <Link className="btn-link" href={`/c/${token}`}>
          {t.card.toCard}
        </Link>
      </Screen>
    </>
  );
}
