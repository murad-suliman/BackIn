"use client";
import Link from "next/link";
import { useActionState, useState } from "react";
import { deleteData, getCard, requestCard, requestDelete, setReminders, type JoinState } from "@/app/customer-actions";
import { brand } from "@/lib/color";
import { isEmail, type Joining } from "@/lib/join-form";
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
  const v = state.values;
  if (state.sentTo && v) {
    return (
      <CodeStep verify={getCard.bind(null, shop.code, v)} sent={t.customer.sent(state.sentTo, isEmail(state.sentTo))}>
        <button type="button" className="btn-link" onClick={() => restart(v)}>
          {t.customer.again}
        </button>
      </CodeStep>
    );
  }
  return (
    <form action={send} className="flex flex-col gap-4" noValidate>
      <Field label={t.customer.name} name="name" autoComplete="name" maxLength={80} defaultValue={v?.name} error={state.errors?.name} />
      <Field
        label={t.customer.contact}
        name="contact"
        inputMode="email"
        autoComplete="tel"
        autoCapitalize="none"
        maxLength={254}
        defaultValue={v?.contact}
        error={state.errors?.contact}
        note={t.customer.contactNote}
      />
      <label className="flex items-start gap-3 text-[15px]">
        <input type="checkbox" name="agreed" defaultChecked={v?.agreed} className="size-6.5 shrink-0 accent-navy" />
        <span>
          {t.customer.consent(shop.name)} <strong className="font-semibold">{t.customer.optional}</strong>
        </span>
      </label>
      <Problem>{state.error}</Problem>
      <Submit style={brand(shop.color)}>{t.customer.submit}</Submit>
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
        <CodeStep verify={deleteData.bind(null, token, state.sentTo)} sent={t.customer.sent(state.sentTo, isEmail(state.sentTo))}>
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
