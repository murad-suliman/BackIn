import { RemindersForm } from "@/components/reminders";
import { StepBar } from "@/components/setup";
import { Screen } from "@/components/ui";
import { requireMember } from "@/lib/access";
import { shopSetup } from "@/lib/shop";

export default async function RemindersPage({ params }: PageProps<"/shops/[shopId]/reminders">) {
  const { client, shop } = await requireMember((await params).shopId, "owner");
  const { reminders } = await shopSetup(client, shop.id);
  return (
    <>
      <StepBar shop={shop} step="reminders" />
      <Screen>
        <RemindersForm shop={shop} saved={reminders} live={Boolean(shop.published_at)} />
      </Screen>
    </>
  );
}
