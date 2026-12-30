import { redirect } from "next/navigation";
import { ShopForm } from "@/components/forms";
import { Screen, SignOut, TopBar } from "@/components/ui";
import { requireUser } from "@/lib/access";
import { parsePhone } from "@/lib/phone";
import { t } from "@/messages/en";

export default async function Setup() {
  const { client, claims, userId } = await requireUser();
  const { count } = await client
    .from("shop_members")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .is("removed_at", null);
  if (count || !claims.email) redirect("/go");
  const mobile = parsePhone(String(claims.user_metadata?.mobile ?? ""), { mobile: true });
  return (
    <>
      <TopBar title={t.steps.details} note={t.steps.of(2)} />
      <Screen>
        <ShopForm mobile={mobile ?? undefined} />
        <SignOut />
      </Screen>
    </>
  );
}
