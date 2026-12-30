import Link from "next/link";
import { redirect } from "next/navigation";
import { Screen, SignOut, TopBar } from "@/components/ui";
import { requireMember } from "@/lib/access";
import { shopSetup } from "@/lib/shop";
import { t } from "@/messages/en";

export default async function ShopHome({ params }: PageProps<"/shops/[shopId]">) {
  const { shopId } = await params;
  const { client, shop, role } = await requireMember(shopId);
  if (role === "barber") redirect(`/shops/${shop.id}/scan`); // the only page a barber needs
  if (!shop.published_at) redirect(`/shops/${shop.id}/${(await shopSetup(client, shop.id)).missing}`); // finish the setup first
  return (
    <>
      <TopBar title={shop.name} />
      <Screen>
        <Link className="btn" href={`/shops/${shop.id}/scan`}>
          {t.home.scan}
        </Link>
        <nav aria-label={t.home.settings} className="card divide-y divide-line py-1">
          {[
            ["visits", t.home.visits],
            ["poster", t.poster.title],
            ["services", t.steps.services],
            ["look", t.steps.look],
            ["reward", t.steps.reward],
            ["reminders", t.steps.reminders],
            ["staff", t.steps.staff],
            ["details", t.steps.details],
          ].map(([path, name]) => (
            <Link key={path} href={`/shops/${shop.id}/${path}`} className="flex min-h-16 items-center font-semibold">
              {name}
            </Link>
          ))}
        </nav>
        <SignOut />
      </Screen>
    </>
  );
}
