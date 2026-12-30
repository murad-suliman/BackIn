import Link from "next/link";
import { redirect } from "next/navigation";
import { LoyaltyCard } from "@/components/loyalty-card";
import { PublishForm } from "@/components/publish";
import { StepBar } from "@/components/setup";
import { Screen } from "@/components/ui";
import { requireMember } from "@/lib/access";
import { shopSetup } from "@/lib/shop";
import { t } from "@/messages/en";

export default async function Publish({ params }: PageProps<"/shops/[shopId]/publish">) {
  const { client, shop } = await requireMember((await params).shopId, "owner");
  const { services, program, reminders, missing } = await shopSetup(client, shop.id);
  if (missing !== "publish" || !program || !reminders) redirect(`/shops/${shop.id}/${missing}`);
  const [members, invites] = await Promise.all([
    client.from("shop_members").select("id", { count: "exact", head: true }).eq("shop_id", shop.id).eq("role", "barber").is("removed_at", null),
    client.from("shop_invites").select("id", { count: "exact", head: true }).eq("shop_id", shop.id).is("accepted_at", null).is("cancelled_at", null),
  ]);
  for (const { error } of [members, invites]) if (error) throw error;
  const rows = [
    ["details", shop.name],
    ["services", String(services.length)],
    ["look", shop.logo_id ? t.publish.logo : t.publish.initials],
    ["reward", t.publish.offer(program.stamps_needed, program.reward)],
    ["reminders", t.publish.reminders(Number(reminders.first_on) + Number(reminders.second_on))],
    ["staff", String((members.count ?? 0) + (invites.count ?? 0))],
  ] as const;
  return (
    <>
      <StepBar shop={shop} step="publish" />
      <Screen>
        <p>{t.publish.lead}</p>
        <LoyaltyCard name={shop.name} color={shop.color} logo={shop.logo_id} stamps={2} needed={program.stamps_needed} reward={program.reward} />
        <nav aria-label={t.steps.publish} className="card divide-y divide-line py-1">
          {rows.map(([step, value]) => (
            <Link key={step} href={`/shops/${shop.id}/${step}`} className="flex min-h-13 items-center justify-between gap-4 py-2">
              <span>{t.steps[step]}</span>
              <b className="min-w-0 text-end font-semibold break-words">{value}</b>
            </Link>
          ))}
        </nav>
        <PublishForm shopId={shop.id} />
      </Screen>
    </>
  );
}
