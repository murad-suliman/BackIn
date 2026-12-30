"use client";
import Link from "next/link";
import { useActionState } from "react";
import { publishShop } from "@/app/actions";
import { t } from "@/messages/en";
import { Problem, Submit } from "./form";

export function PublishForm({ shopId }: { shopId: string }) {
  const [state, publish] = useActionState(publishShop.bind(null, shopId), {});
  return (
    <form action={publish} className="flex flex-col gap-4">
      <div className="card flex flex-col gap-2">
        <label className="flex items-start gap-3">
          <input type="checkbox" name="agreed" className="size-6.5 shrink-0 accent-navy" />
          <span>{t.publish.agree}</span>
        </label>
        <Link href="/agreement" target="_blank" className="btn-link self-start">
          {t.publish.read}
        </Link>
      </div>
      <Problem>{state.error}</Problem>
      <Submit>{t.publish.submit}</Submit>
    </form>
  );
}
