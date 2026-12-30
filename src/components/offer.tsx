"use client";
import { useActionState, useState } from "react";
import { saveProgram } from "@/app/actions";
import { t } from "@/messages/en";
import { Problem, Submit } from "./form";
import { LoyaltyCard } from "./loyalty-card";

type Offer = { stamps: number; reward: string; color: string };

type ChoicesProps = { label: string; options: (string | number)[]; value: string | number; pick: (value: string) => void };

/** Buttons, not radios: React resets a form after saving, and radios would show the wrong choice. */
export const Choices = ({ label, options, value, pick }: ChoicesProps) => (
  <div role="group" aria-label={label} className="flex flex-wrap gap-2">
    <p className="basis-full font-semibold">{label}</p>
    {options.map((o) => (
      <button
        key={o}
        type="button"
        aria-pressed={o === value}
        onClick={() => pick(String(o))}
        className="min-h-11 cursor-pointer rounded-full border border-[#b9bec9] bg-white px-4 text-[15px] aria-pressed:border-navy aria-pressed:bg-navy aria-pressed:text-white"
      >
        {o}
      </button>
    ))}
  </div>
);

export function OfferForm({ shop, saved }: { shop: { id: string; name: string }; saved: Offer | null }) {
  const [offer, setOffer] = useState<Offer>(saved ?? { stamps: 5, reward: t.offer.rewards[0]!, color: "#12265a" });
  const [state, save] = useActionState(saveProgram.bind(null, shop.id), {});
  return (
    <form action={save} className="flex flex-col gap-5">
      <input type="hidden" name="stamps" value={offer.stamps} />
      <input type="hidden" name="reward" value={offer.reward} />
      <input type="hidden" name="color" value={offer.color} />
      <LoyaltyCard name={shop.name} color={offer.color} stamps={1} needed={offer.stamps} reward={offer.reward} />
      <Choices label={t.offer.stamps} options={[5, 6, 8, 10]} value={offer.stamps} pick={(v) => setOffer({ ...offer, stamps: Number(v) })} />
      <Choices label={t.offer.reward} options={t.offer.rewards} value={offer.reward} pick={(reward) => setOffer({ ...offer, reward })} />
      <label className="flex items-center justify-between gap-3 font-semibold">
        {t.offer.color}
        <input type="color" value={offer.color} onChange={(e) => setOffer({ ...offer, color: e.target.value })} className="h-13 w-24 cursor-pointer rounded-xl border border-[#8a919e] bg-white p-1" />
      </label>
      <p className="text-sm text-muted">{t.offer.readable}</p>
      <Problem>{state.error}</Problem>
      {state.ok && <p role="status">{t.offer.saved}</p>}
      <Submit>{saved ? t.offer.submit : t.offer.publish}</Submit>
      {saved && <p className="text-sm text-muted">{t.offer.later}</p>}
    </form>
  );
}
