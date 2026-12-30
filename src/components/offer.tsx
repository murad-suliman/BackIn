"use client";
import { useActionState, useState } from "react";
import { saveProgram } from "@/app/actions";
import { rewardCost, rewardOptions, type Service } from "@/lib/setup";
import type { Program } from "@/lib/shop";
import { t } from "@/messages/en";
import { Problem, Submit } from "./form";
import { LoyaltyCard } from "./loyalty-card";

type ChoicesProps<T> = { label: string; options: readonly T[]; value: T; pick: (value: T) => void; show?: (value: T) => string };

/** Buttons, not radios: React resets a form after saving, and radios would show the wrong choice. */
export const Choices = <T extends string | number>({ label, options, value, pick, show = String }: ChoicesProps<T>) => (
  <div role="group" aria-label={label} className="flex flex-wrap gap-2">
    <p className="basis-full font-semibold">{label}</p>
    {options.map((o) => (
      <button
        key={o}
        type="button"
        aria-pressed={o === value}
        onClick={() => pick(o)}
        className="min-h-11 cursor-pointer rounded-3xl border border-[#b9bec9] bg-white px-4 py-2 text-start text-[15px] aria-pressed:border-navy aria-pressed:bg-navy aria-pressed:text-white"
      >
        {show(o)}
      </button>
    ))}
  </div>
);

type Shop = { id: string; name: string; color: string; logo_id: string | null };

export function RewardForm({ shop, services, saved, live }: { shop: Shop; services: Service[]; saved: Program | null; live: boolean }) {
  const rewards = rewardOptions(services).map((o) => o.name);
  const [stamps, setStamps] = useState(saved?.stamps_needed ?? 5);
  const [reward, setReward] = useState(saved?.reward ?? rewards[0]!);
  const [months, setMonths] = useState(saved ? (saved.valid_months ?? 0) : 6);
  const [state, save] = useActionState(saveProgram.bind(null, shop.id), {});
  const cost = rewardCost(services, stamps, reward);
  // A saved choice that is no longer on the list stays visible until the owner picks another.
  const withSaved = <T,>(list: T[], value?: T) => (value === undefined || list.includes(value) ? list : [value, ...list]);
  return (
    <form action={save} className="flex flex-col gap-5">
      <input type="hidden" name="stamps" value={stamps} />
      <input type="hidden" name="reward" value={reward} />
      <input type="hidden" name="months" value={months} />
      <LoyaltyCard name={shop.name} color={shop.color} logo={shop.logo_id} stamps={2} needed={stamps} reward={reward} />
      <Choices label={t.reward.stamps} options={withSaved([5, 6, 8, 10], saved?.stamps_needed)} value={stamps} pick={setStamps} />
      <Choices label={t.reward.reward} options={withSaved(rewards, saved?.reward)} value={reward} pick={setReward} />
      <Choices label={t.reward.valid} options={withSaved([3, 6, 12], saved ? (saved.valid_months ?? 0) : undefined)} value={months} pick={setMonths} show={t.reward.months} />
      {cost && (
        <section className="card">
          <h2 className="text-sm text-muted">{t.reward.costs}</h2>
          <p className="font-semibold">{cost}</p>
        </section>
      )}
      <Problem>{state.error}</Problem>
      {state.ok && <p role="status">{t.details.saved}</p>}
      <Submit>{live ? t.details.submit : t.steps.next}</Submit>
      <p className="text-sm text-muted">{t.reward.later}</p>
    </form>
  );
}
