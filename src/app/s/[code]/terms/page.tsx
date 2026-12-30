import Link from "next/link";
import { ShopHeader, Unavailable } from "@/components/loyalty-card";
import { joinPage } from "@/lib/customer";
import { t } from "@/messages/en";

export default async function Terms({ params }: PageProps<"/s/[code]/terms">) {
  const { code } = await params;
  const shop = await joinPage(code);
  if (!shop) return <Unavailable />;
  return (
    <div className="grow bg-white">
      <ShopHeader name={shop.shop_name} color={shop.color} logo={shop.logo}>
        <h1 className="text-2xl font-bold">{t.customer.terms}</h1>
      </ShopHeader>
      <div className="flex flex-col gap-4 p-5">
        <h2 className="text-lg font-semibold">{t.customer.how}</h2>
        <p>{t.customer.howText(shop.stamps_needed, shop.reward, shop.valid_months)}</p>
        <h2 className="text-lg font-semibold">{t.customer.data}</h2>
        <p>{t.customer.dataText(shop.shop_name)}</p>
        <p>{t.customer.rights}</p>
        <Link className="btn btn-plain" href={`/s/${code}`}>
          {t.back}
        </Link>
      </div>
    </div>
  );
}
