import { JoinForm } from "@/components/forms";
import { Screen, initials } from "@/components/ui";
import { showPhone } from "@/lib/phone";
import { supabase } from "@/lib/supabase";
import { t } from "@/messages/en";

export default async function Join({ params }: PageProps<"/join/[token]">) {
  const { token } = await params;
  const { data, error } = await (await supabase())
    .rpc("invite_preview", { p_token: token })
    .maybeSingle<{ shop_name: string; name: string; phone: string }>();
  if (error) throw error;
  if (!data) {
    return (
      <Screen plain>
        <h1 className="text-2xl font-bold">{t.join.invalidTitle}</h1>
        <p>{t.join.invalid}</p>
      </Screen>
    );
  }
  return (
    <Screen plain>
      <span aria-hidden="true" className="grid size-10.5 place-items-center rounded-xl bg-navy font-head font-bold text-white">
        {initials(data.shop_name)}
      </span>
      <h1 className="text-2xl font-bold break-words">{t.join.title(data.shop_name)}</h1>
      <p>{t.join.hello(data.name)}</p>
      <JoinForm token={token} phone={showPhone(data.phone)} />
    </Screen>
  );
}
