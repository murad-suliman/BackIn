import { ShopForm } from "@/components/forms";
import { StepBar } from "@/components/setup";
import { Screen, SignOut } from "@/components/ui";
import { requireMember } from "@/lib/access";
import { showPhone } from "@/lib/phone";

export default async function Details({ params }: PageProps<"/shops/[shopId]/details">) {
  const { shopId } = await params;
  const { shop } = await requireMember(shopId, "owner");
  return (
    <>
      <StepBar shop={shop} step="details" />
      <Screen>
        <ShopForm shop={{ ...shop, phone: showPhone(shop.phone) }} live={Boolean(shop.published_at)} />
        {!shop.published_at && <SignOut />}
      </Screen>
    </>
  );
}
