import { Till } from "@/components/till";
import { Screen, SignOut, TopBar } from "@/components/ui";
import { requireMember } from "@/lib/access";
import { t } from "@/messages/en";

/** This page is also kept on the phone for when there is no internet, so it must not contain customer data. */
export default async function Scan({ params }: PageProps<"/shops/[shopId]/scan">) {
  const { shopId } = await params;
  const { client, shop, role, userId } = await requireMember(shopId);
  const [services, programs] = await Promise.all([
    client.from("services").select("id, name, price_cents").eq("shop_id", shop.id).is("archived_at", null).order("position"),
    client.from("programs").select("id", { count: "exact", head: true }).eq("shop_id", shop.id),
  ]);
  for (const { error } of [services, programs]) if (error) throw error;
  const ready = services.data!.length > 0 && programs.count! > 0;
  return (
    <>
      <TopBar title={t.till.title} back={role === "owner" ? `/shops/${shop.id}` : undefined} />
      <Screen>
        {ready ? <Till shop={{ id: shop.id, memberId: userId, owner: role === "owner", services: services.data! }} /> : <p className="card">{t.till.notReady}</p>}
        {role === "barber" && <SignOut />}
      </Screen>
    </>
  );
}
