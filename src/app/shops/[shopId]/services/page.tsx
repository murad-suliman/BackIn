import { ServicesForm } from "@/components/services";
import { StepBar } from "@/components/setup";
import { Screen } from "@/components/ui";
import { requireMember } from "@/lib/access";
import { amount } from "@/lib/money";
import { t } from "@/messages/en";

export default async function Services({ params }: PageProps<"/shops/[shopId]/services">) {
  const { shopId } = await params;
  const { client, shop } = await requireMember(shopId, "owner");
  const { data, error } = await client.from("services").select("name, price_cents").eq("shop_id", shop.id).is("archived_at", null).order("position");
  if (error) throw error;
  const saved = data.map((s) => ({ name: s.name as string, price: amount(s.price_cents) }));
  return (
    <>
      <StepBar shop={shop} step="services" />
      <Screen>
        <ServicesForm shopId={shop.id} live={Boolean(shop.published_at)} saved={saved.length ? saved : t.services.suggested.map((name) => ({ name, price: "" }))} />
      </Screen>
    </>
  );
}
