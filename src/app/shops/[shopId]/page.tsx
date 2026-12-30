import Link from "next/link";
import { redirect } from "next/navigation";
import { Screen, SignOut, TopBar } from "@/components/ui";
import { requireMember } from "@/lib/access";
import { t } from "@/messages/en";

export default async function ShopHome({ params }: PageProps<"/shops/[shopId]">) {
  const { shopId } = await params;
  const { shop, role } = await requireMember(shopId);
  if (role === "barber") redirect(`/shops/${shop.id}/scan`); // the only page a barber needs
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
            ["services", t.home.services],
            ["card", t.home.card],
            ["details", t.home.details],
            ["staff", t.home.staff],
          ].map(([path, name]) => (
            <Link key={path} href={`/shops/${shop.id}/${path}`} className="flex min-h-16 items-center font-semibold">
              {name}
            </Link>
          ))}
        </nav>
        <p className="text-sm text-muted">{t.home.needs}</p>
        <SignOut />
      </Screen>
    </>
  );
}
