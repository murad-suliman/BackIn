import Link from "next/link";
import { Screen, SignOut, TopBar } from "@/components/ui";
import { requireMember } from "@/lib/access";
import { t } from "@/messages/en";

export default async function ShopHome({ params }: PageProps<"/shops/[shopId]">) {
  const { shopId } = await params;
  const { shop, role } = await requireMember(shopId);
  return (
    <>
      <TopBar title={shop.name} />
      <Screen>
        {role === "owner" ? (
          <nav aria-label={t.home.settings} className="card divide-y divide-line py-1">
            {[
              ["card", t.home.card],
              ["details", t.home.details],
              ["staff", t.home.staff],
            ].map(([path, name]) => (
              <Link key={path} href={`/shops/${shop.id}/${path}`} className="flex min-h-16 items-center font-semibold">
                {name}
              </Link>
            ))}
          </nav>
        ) : (
          <section className="card flex flex-col gap-2">
            <h2 className="text-lg font-semibold">{t.home.barberTitle}</h2>
            <p>{t.home.barber}</p>
          </section>
        )}
        <SignOut />
      </Screen>
    </>
  );
}
