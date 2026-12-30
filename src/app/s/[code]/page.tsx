import type { Metadata } from "next";
import Link from "next/link";
import { JoinCard } from "@/components/customer";
import { ShopHeader, Unavailable } from "@/components/loyalty-card";
import { cardPage, joinPage, rememberedCard } from "@/lib/customer";
import { t } from "@/messages/en";

export async function generateMetadata({ params }: PageProps<"/s/[code]">): Promise<Metadata> {
  return { title: (await joinPage((await params).code))?.shop_name ?? t.app };
}

export default async function JoinShop({ params }: PageProps<"/s/[code]">) {
  const { code } = await params;
  const shop = await joinPage(code);
  if (!shop) return <Unavailable />;
  const remembered = await rememberedCard(code);
  const card = remembered && (await cardPage(remembered));
  return (
    <div className="grow bg-white">
      <ShopHeader name={shop.shop_name} color={shop.color} logo={shop.logo}>
        <h1 className="text-[28px] font-bold">{t.customer.headline(shop.stamps_needed, shop.reward)}</h1>
        <p className="text-[15px]">{t.customer.lead}</p>
      </ShopHeader>
      <div className="flex flex-col gap-4 p-5">
        {card && (
          <section className="flex flex-col gap-3 rounded-2xl bg-page p-4">
            <p>{t.customer.have}</p>
            <Link className="btn" href={`/c/${remembered}`}>
              {t.customer.open}
            </Link>
          </section>
        )}
        <JoinCard shop={{ code, name: shop.shop_name, color: shop.color }} />
      </div>
    </div>
  );
}
