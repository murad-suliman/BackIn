import { Screen, TopBar } from "@/components/ui";
import { Reverse } from "@/components/visits";
import { requireMember } from "@/lib/access";
import { showTime } from "@/lib/dates";
import { money } from "@/lib/money";
import { t } from "@/messages/en";

type Visit = {
  id: string; kind: "paid" | "reward"; service_name: string; amount_cents: number; currency: string; staff_name: string; visited_at: string; recorded_at: string;
  approval_reason: string | null; reversed_at: string | null; reversed_by: string | null; reverse_reason: string | null; customers: { full_name: string } | null;
};

export default async function Visits({ params }: PageProps<"/shops/[shopId]/visits">) {
  const { shopId } = await params;
  const { client, shop } = await requireMember(shopId, "owner");
  const [visits, settings] = await Promise.all([
    client
      .from("visits")
      .select("id, kind, service_name, amount_cents, currency, staff_name, visited_at, recorded_at, approval_reason, reversed_at, reversed_by, reverse_reason, customers(full_name)")
      .eq("shop_id", shop.id)
      .order("visited_at", { ascending: false })
      .limit(50)
      .overrideTypes<Visit[], { merge: false }>(),
    client.from("shops").select("timezone").eq("id", shop.id).single(),
  ]);
  if (visits.error) throw visits.error;
  if (settings.error) throw settings.error;
  return (
    <>
      <TopBar title={t.home.visits} back={`/shops/${shop.id}`} />
      <Screen>
        {visits.data.length === 0 && <p>{t.visits.empty}</p>}
        <ul className="flex flex-col gap-3">
          {visits.data.map((v) => (
            <li key={v.id} className="card flex flex-col gap-1">
              <p className="flex justify-between gap-3 font-semibold">
                <span className="min-w-0 break-words">{v.customers?.full_name ?? t.visits.deleted}</span>
                <span className={`shrink-0 ${v.reversed_at ? "line-through" : ""}`}>{v.kind === "reward" ? t.visits.free : money(v.amount_cents, v.currency)}</span>
              </p>
              <p className="text-sm text-muted">
                {v.service_name} · {showTime(v.visited_at, settings.data.timezone)} · {t.visits.by(v.staff_name)}
              </p>
              {v.approval_reason && <p className="text-sm">{t.visits.extra(v.approval_reason)}</p>}
              {Date.parse(v.recorded_at) - Date.parse(v.visited_at) > 60_000 && <p className="text-sm">{t.visits.late}</p>}
              {v.reversed_at ? <p className="text-sm font-semibold">{t.visits.reversed(v.reversed_by!, v.reverse_reason!)}</p> : <Reverse id={v.id} kind={v.kind} />}
            </li>
          ))}
        </ul>
      </Screen>
    </>
  );
}
