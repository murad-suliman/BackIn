import { ShopForm } from "@/components/forms";
import { Screen, TopBar } from "@/components/ui";
import { requireMember } from "@/lib/access";
import { showPhone } from "@/lib/phone";
import { t } from "@/messages/en";

export default async function Details({ params }: PageProps<"/shops/[shopId]/details">) {
  const { shopId } = await params;
  const { shop } = await requireMember(shopId, "owner");
  return (
    <>
      <TopBar title={t.home.details} back={`/shops/${shop.id}`} />
      <Screen>
        <ShopForm shop={{ ...shop, phone: showPhone(shop.phone) }} />
      </Screen>
    </>
  );
}
