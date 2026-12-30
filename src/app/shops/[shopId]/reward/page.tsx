import { redirect } from "next/navigation";
import { RewardForm } from "@/components/offer";
import { StepBar } from "@/components/setup";
import { Screen } from "@/components/ui";
import { requireMember } from "@/lib/access";
import { shopSetup } from "@/lib/shop";

export default async function Reward({ params }: PageProps<"/shops/[shopId]/reward">) {
  const { client, shop } = await requireMember((await params).shopId, "owner");
  const { services, program } = await shopSetup(client, shop.id);
  if (!services.length) redirect(`/shops/${shop.id}/services`); // rewards are the shop's own services
  return (
    <>
      <StepBar shop={shop} step="reward" />
      <Screen>
        <RewardForm shop={shop} services={services} saved={program} live={Boolean(shop.published_at)} />
      </Screen>
    </>
  );
}
