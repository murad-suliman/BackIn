import { LookForm } from "@/components/look";
import { StepBar } from "@/components/setup";
import { Screen } from "@/components/ui";
import { requireMember } from "@/lib/access";
import { rewardOptions } from "@/lib/setup";
import { shopSetup } from "@/lib/shop";

export default async function Look({ params }: PageProps<"/shops/[shopId]/look">) {
  const { client, shop } = await requireMember((await params).shopId, "owner");
  const { services, program } = await shopSetup(client, shop.id);
  const card = { stamps: program?.stamps_needed ?? 5, reward: program?.reward ?? rewardOptions(services)[0]?.name ?? "" };
  return (
    <>
      <StepBar shop={shop} step="look" />
      <Screen>
        <LookForm shop={shop} card={card} live={Boolean(shop.published_at)} />
      </Screen>
    </>
  );
}
