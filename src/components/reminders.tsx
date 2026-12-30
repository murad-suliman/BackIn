"use client";
import { useActionState, useState } from "react";
import { saveReminders } from "@/app/actions";
import { FIRST_REMINDERS, dayLimits, type Reminders } from "@/lib/setup";
import { t } from "@/messages/en";
import { Problem, Submit } from "./form";
import { Choices } from "./offer";

const round = "size-11 cursor-pointer rounded-full border border-[#9ba2af] bg-white text-xl disabled:cursor-default disabled:text-[#b9bec9]";

export function RemindersForm({ shop, saved, live }: { shop: { id: string; name: string }; saved: Reminders | null; live: boolean }) {
  const [now, setNow] = useState(saved ?? FIRST_REMINDERS);
  const [state, save] = useActionState(saveReminders.bind(null, shop.id), {});
  const change = (part: Partial<Reminders>) => setNow({ ...now, ...part });
  const limits = dayLimits(now);
  return (
    <form action={save} className="flex flex-col gap-4">
      <input type="hidden" name="reminders" value={JSON.stringify(now)} />
      <p>{t.reminders.lead}</p>
      {(["first", "second"] as const).map((which) => {
        const [on, days, chosen] = [now[`${which}_on`], now[`${which}_days`], now[`${which}_text`]];
        const texts = which === "second" && now.offer ? t.reminders.offerTexts : t.reminders[`${which}Texts`];
        const [min, max] = limits[which];
        return (
          <section key={which} aria-label={t.reminders[which]} className="card flex flex-col gap-3">
            <label className="flex min-h-11 items-center justify-between gap-3 text-lg font-semibold">
              {t.reminders[which]}
              <input type="checkbox" checked={on} onChange={(e) => change({ [`${which}_on`]: e.target.checked })} className="size-6.5 accent-navy" />
            </label>
            {on && (
              <>
                <div className="flex items-center gap-3">
                  <p className="grow">{t.reminders.days}</p>
                  <button type="button" className={round} aria-label={t.reminders.fewer} disabled={days <= min} onClick={() => change({ [`${which}_days`]: days - 1 })}>
                    −
                  </button>
                  <output className="min-w-8 text-center text-lg font-semibold">{days}</output>
                  <button type="button" className={round} aria-label={t.reminders.more} disabled={days >= max} onClick={() => change({ [`${which}_days`]: days + 1 })}>
                    +
                  </button>
                </div>
                <Choices label={t.reminders.choose} options={[0, 1, 2]} value={chosen} pick={(text) => change({ [`${which}_text`]: text })} show={(i) => texts[i]!} />
                <div>
                  <p className="text-sm text-muted">{t.reminders.see}</p>
                  <p className="mt-1 rounded-xl bg-page p-3">{t.reminders.message(shop.name, texts[chosen]!)}</p>
                </div>
              </>
            )}
          </section>
        );
      })}
      {now.second_on && (
        <section className="card flex flex-col gap-2">
          <Choices label={t.reminders.offer} options={[...t.reminders.offers, ""]} value={now.offer ?? ""} pick={(offer) => change({ offer: offer || null })} show={(o) => o || t.reminders.noOffer} />
          <p className="text-sm text-muted">{t.reminders.offerNote}</p>
        </section>
      )}
      <p className="text-sm text-muted">{t.reminders.rules}</p>
      <p className="rounded-xl bg-[#e1e5f0] px-4 py-3 text-[15px]">{t.reminders.notYet}</p>
      <Problem>{state.error}</Problem>
      {state.ok && <p role="status">{t.details.saved}</p>}
      <Submit>{live ? t.details.submit : t.steps.next}</Submit>
    </form>
  );
}
