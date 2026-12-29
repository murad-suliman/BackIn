import Link from "next/link";
import { redirect } from "next/navigation";
import { Screen, SignOut, TopBar } from "@/components/ui";
import { requireUser } from "@/lib/access";
import { t } from "@/messages/en";

/** The one place that decides where a signed-in person belongs. */
export default async function Go() {
  const { client, claims, userId } = await requireUser();
  const [members, platform] = await Promise.all([
    client.from("shop_members").select("shop_id, shops(name)").eq("user_id", userId).is("removed_at", null).order("created_at"),
    client.from("platform_admins").select("user_id").maybeSingle(),
  ]);
  if (members.error) throw members.error;
  if (platform.error) throw platform.error;
  const [first, ...others] = members.data;
  if (platform.data) redirect("/platform");
  if (!first && claims.email) redirect("/setup");
  if (first && others.length === 0) redirect(`/shops/${first.shop_id}`);
  if (!first) {
    return (
      <Screen plain>
        <h1 className="text-2xl font-bold">{t.none.title}</h1>
        <p>{t.none.text}</p>
        <SignOut />
      </Screen>
    );
  }
  return (
    <>
      <TopBar title={t.choose} />
      <Screen>
        {members.data.map((m) => (
          <Link key={m.shop_id} href={`/shops/${m.shop_id}`} className="btn btn-plain">
            {(m.shops as unknown as { name: string }).name}
          </Link>
        ))}
        <SignOut />
      </Screen>
    </>
  );
}
