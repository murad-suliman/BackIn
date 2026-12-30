import { t } from "@/messages/en";
import { money } from "./money";

/** The pages of the setup, in order. Making the account and the shop are steps 1 and 2. The same pages are the settings later. */
export const STEPS = ["details", "services", "look", "reward", "reminders", "staff", "publish"] as const;
export type Step = (typeof STEPS)[number];
export const stepNumber = (step: Step) => STEPS.indexOf(step) + 2;
export const nextStep = (step: Step) => STEPS[STEPS.indexOf(step) + 1] ?? "publish";
export const lastStep = (step: Step) => STEPS[STEPS.indexOf(step) - 1];

export const PRESETS = ["#12265a", "#7a1f2b", "#0f4c3f", "#1b1b1d", "#e8edf5", "#f3d34a"] as const;
export const FIRST_COLOR = PRESETS[0];

export type Service = { name: string; price_cents: number };
export type RewardOption = { name: string; worth: number; full: number };

/** "Skin fade" as "skin fade", but "VIP cut" stays. */
const inside = (name: string) => (/^\p{Lu}(?!\p{Lu})/u.test(name) ? name[0]!.toLowerCase() + name.slice(1) : name);

/** Any service for free, or half off the first one, which is the shop's usual paid visit. */
export function rewardOptions(services: Service[]): RewardOption[] {
  const [main] = services;
  if (!main) return [];
  return [
    ...services.map((s) => ({ name: t.reward.free(inside(s.name)), worth: s.price_cents, full: s.price_cents })),
    { name: t.reward.half(inside(main.name)), worth: Math.round(main.price_cents / 2), full: main.price_cents },
  ].filter((o) => o.name.length <= 80);
}

/** What the reward costs the shop when every paid visit is the first service. */
export function rewardCost(services: Service[], stamps: number, reward: string) {
  const [main] = services;
  const option = rewardOptions(services).find((o) => o.name === reward);
  if (!main || !option) return undefined;
  const paid = stamps * main.price_cents;
  return t.reward.cost(money(option.worth), money(paid), Math.round((100 * option.worth) / (paid + option.full)));
}

export type Reminders = {
  first_on: boolean; first_days: number; first_text: number;
  second_on: boolean; second_days: number; second_text: number;
  offer: string | null;
};
export const FIRST_REMINDERS: Reminders = { first_on: true, first_days: 30, first_text: 0, second_on: true, second_days: 45, second_text: 0, offer: "20% off" };
/** The database holds the same limits. */
export const dayLimits = (r: Reminders) => ({ first: [14, r.second_days - 7], second: [r.first_days + 7, 59] }) as const;

/** The phone sends a small JPEG. Anything else is refused here and again by the database. */
export function readLogo(base64: string) {
  const jpeg = Buffer.from(base64, "base64");
  return jpeg.length > 3 && jpeg.length <= 300_000 && jpeg.subarray(0, 3).toString("hex") === "ffd8ff" ? jpeg.toString("base64") : undefined;
}
