import { redirect } from "next/navigation";
import type { ShopRow } from "@/lib/access";
import { lastStep, stepNumber, type Step } from "@/lib/setup";
import { t } from "@/messages/en";
import { TopBar } from "./ui";

/** Before the shop is published the page is a step of the setup. After that it is a settings page. */
export function StepBar({ shop, step }: { shop: ShopRow; step: Step }) {
  if (shop.published_at) {
    if (step === "publish") redirect(`/shops/${shop.id}`);
    return <TopBar title={t.steps[step]} back={`/shops/${shop.id}`} />;
  }
  const last = lastStep(step);
  return <TopBar title={t.steps[step]} back={last && `/shops/${shop.id}/${last}`} note={t.steps.of(stepNumber(step))} />;
}
