"use client";
import Link from "next/link";
import { useActionState, useState } from "react";
import { deleteData, getCard, requestCard, requestDelete, setReminders, type Joining, type JoinState } from "@/app/customer-actions";
import { brand } from "@/lib/color";
import { t } from "@/messages/en";
import { CodeStep } from "./code-flow";
import { Field, Problem, Submit } from "./form";

type Shop = { code: string; name: string; color: string };

/** Going back from the code starts the form again with what was typed. */
export function JoinCard({ shop }: { shop: Shop }) {
  const [start, setStart] = useState<{ key: number; values?: Joining }>({ key: 0 });
  return <JoinSteps key={start.key} shop={shop} initial={start.values} restart={(values) => setStart({ key: start.key + 1, values })} />;
}

function JoinSteps({ shop, initial, restart }: { shop: Shop; initial?: Joining; restart: (values: Joining) => void }) {
  const [state, send] = useActionState<JoinState, FormData>(requestCard.bind(null, shop.code), { values: initial });
  const [byEmail, setByEmail] = useState(initial ? initial.email !== null : false);
  const v = state.values;
  if (state.sentTo && v) {
    return (
      <CodeStep verify={getCard.bind(null, shop.code, v)} sent={t.customer.sent(state.sentTo, v.email !== null)}>
        {v.email === null && (
          <button type="button" className="btn-link" onClick={() => restart({ ...v, email: "" })}>
            {t.customer.noWhatsApp}
          </button>
        )}
        <button type="button" className="btn-link" onClick={() => restart(v)}>
          {t.customer.again}
        </button>
      </CodeStep>
    );
  }
  return (
    <form action={send} className="flex flex-col gap-4" noValidate>
      <Field label={t.customer.name} name="name" autoComplete="given-name" maxLength={80} defaultValue={v?.name} />
      <Field label={t.customer.mobile} name="mobile" type="tel" autoComplete="tel" defaultValue={v?.mobile} />
      {byEmail && <Field label={t.customer.email} name="email" type="email" autoComplete="email" defaultValue={v?.email ?? ""} />}
      <p className="text-sm text-muted">{byEmail ? t.customer.emailNote : t.customer.whatsAppNote}</p>
      <label className="flex items-start gap-3 text-[15px]">
        <input type="checkbox" name="agreed" defaultChecked={v?.agreed} className="size-6.5 shrink-0 accent-navy" />
        <span>
          {t.customer.consent(shop.name)} <strong className="font-semibold">{t.customer.optional}</strong>
        </span>
      </label>
      <Problem>{state.error}</Problem>
      <Submit style={brand(shop.color)}>{t.customer.submit}</Submit>
      <button type="button" className="btn-link" onClick={() => setByEmail(!byEmail)}>
        {byEmail ? t.customer.useWhatsApp : t.customer.useEmail}
      </button>
      <p className="text-sm text-muted">
        {t.customer.legal}{" "}
        <Link href={`/s/${shop.code}/terms`} className="font-semibold text-navy underline underline-offset-3">
          {t.customer.terms}
        </Link>
      </p>
    </form>
  );
}

export function Reminders({ token, on, wording }: { token: string; on: boolean; wording: string }) {
  const [state, save] = useActionState(setReminders.bind(null, token, !on), {});
  return (
    <form action={save} className="card flex flex-col gap-3">
      <h2 className="font-semibold">{t.card.reminders}</h2>
      <p role="status">{on ? t.card.on : t.card.off}</p>
      {!on && <p className="text-[15px]">{wording}</p>}
      <Problem>{state.error}</Problem>
      <Submit className="btn btn-plain">{on ? t.card.turnOff : t.card.turnOn}</Submit>
      <p className="text-sm text-muted">{t.card.either}</p>
    </form>
  );
}

export function DeleteData({ token }: { token: string }) {
  const [asking, setAsking] = useState(false);
  const [state, send] = useActionState<JoinState>(requestDelete.bind(null, token), {});
  const keep = (
    <button type="button" className="btn btn-plain" onClick={() => location.reload()}>
      {t.card.keepCard}
    </button>
  );
  if (!asking) {
    return (
      <button className="btn btn-plain text-danger" onClick={() => setAsking(true)}>
        {t.card.remove}
      </button>
    );
  }
  return (
    <section className="card">
      {state.sentTo ? (
        <CodeStep verify={deleteData.bind(null, token, state.sentTo)} sent={t.customer.sent(state.sentTo, state.sentTo.includes("@"))}>
          {keep}
        </CodeStep>
      ) : (
        <form action={send} className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold">{t.card.removeTitle}</h2>
          <p>{t.card.removeText}</p>
          <p>{t.card.removeCode}</p>
          <Problem>{state.error}</Problem>
          <Submit className="btn bg-danger">{t.card.removeSend}</Submit>
          {keep}
        </form>
      )}
    </section>
  );
}
