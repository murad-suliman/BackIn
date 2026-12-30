import Link from "next/link";
import { EndAccess, InviteForm, PinForm } from "@/components/staff";
import { StepBar } from "@/components/setup";
import { Screen, initials } from "@/components/ui";
import { requireMember } from "@/lib/access";
import { t } from "@/messages/en";

export default async function Staff({ params }: PageProps<"/shops/[shopId]/staff">) {
  const { shopId } = await params;
  const { client, shop } = await requireMember(shopId, "owner");
  const [members, invites, pin] = await Promise.all([
    client.from("shop_members").select("id, display_name").eq("shop_id", shop.id).eq("role", "barber").is("removed_at", null).order("created_at"),
    client.from("shop_invites").select("id, name, expires_at").eq("shop_id", shop.id).is("accepted_at", null).is("cancelled_at", null).order("created_at"),
    client.rpc("has_owner_pin", { p_shop_id: shop.id }),
  ]);
  if (members.error) throw members.error;
  if (invites.error) throw invites.error;
  const now = new Date().toISOString();
  const people = [
    ...members.data.map((m) => ({ id: m.id, name: m.display_name, kind: "member" as const, status: t.staff.active })),
    ...invites.data.map((i) => ({
      id: i.id,
      name: i.name,
      kind: "invite" as const,
      status: new Date(i.expires_at).toISOString() > now ? t.staff.pending : t.staff.expired,
    })),
  ];
  return (
    <>
      <StepBar shop={shop} step="staff" />
      <Screen>
        <p>{t.staff.lead}</p>
        {people.length > 0 && (
          <ul className="card divide-y divide-line py-1">
            {people.map((p) => (
              <li key={p.id} className="flex min-h-16 flex-wrap items-center gap-3 py-2.5">
                <span aria-hidden="true" className="grid size-11 place-items-center rounded-full bg-[#e1e5f0] font-semibold">
                  {initials(p.name)}
                </span>
                <div className="min-w-0 grow basis-0">
                  <p className="font-semibold break-words">{p.name}</p>
                  <p className="text-sm text-muted">{p.status}</p>
                </div>
                <EndAccess kind={p.kind} id={p.id} name={p.name} />
              </li>
            ))}
          </ul>
        )}
        <InviteForm shopId={shop.id} />
        {(shop.published_at || people.length > 0) && <PinForm shopId={shop.id} isSet={pin.data === true} />}
        {!shop.published_at && (
          <Link className="btn" href={`/shops/${shop.id}/publish`}>
            {people.length ? t.steps.next : t.steps.alone}
          </Link>
        )}
      </Screen>
    </>
  );
}
