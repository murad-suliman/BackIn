import { notFound } from "next/navigation";
import { Screen, SignOut, TopBar } from "@/components/ui";
import { requireUser } from "@/lib/access";
import { t } from "@/messages/en";

export default async function Platform() {
  const { client } = await requireUser();
  const admin = await client.from("platform_admins").select("user_id").maybeSingle();
  if (admin.error) throw admin.error;
  if (!admin.data) notFound();
  const { data: shops, error } = await client.from("shops").select("id, name, created_at").order("created_at", { ascending: false }).limit(200);
  if (error) throw error;
  const date = new Intl.DateTimeFormat("en-IE", { dateStyle: "medium", timeZone: "Europe/Dublin" });
  return (
    <>
      <TopBar title={t.platform.title} />
      <Screen>
        {shops.length === 0 ? (
          <p>{t.platform.empty}</p>
        ) : (
          <ul className="card divide-y divide-line py-1">
            {shops.map((s) => (
              <li key={s.id} className="py-3">
                <b className="break-words">{s.name}</b>
                <p className="text-sm text-muted">
                  {t.platform.since} {date.format(new Date(s.created_at))}
                </p>
              </li>
            ))}
          </ul>
        )}
        <p className="text-sm text-muted">{t.platform.note}</p>
        <SignOut />
      </Screen>
    </>
  );
}
