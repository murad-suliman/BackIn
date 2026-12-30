"use client";
import Link from "next/link";
import { useActionState, useId, useState } from "react";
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
      <Birthday day={v?.day} month={v?.month} error={state.errors?.birthday} />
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

function Birthday({ day, month, error }: { day?: string; month?: string; error?: string }) {
  const id = useId();
  // Safari ignores the height of a select until its own look is turned off.
  const select = "select-arrow min-h-13 w-full appearance-none rounded-xl border border-[#8a919e] bg-white ps-3.5 pe-10 text-[17px] aria-invalid:border-2 aria-invalid:border-danger";
  return (
    <fieldset aria-describedby={id} className="flex flex-col">
      <legend className="mb-1.5 text-[15px] font-semibold">{t.customer.birthday}</legend>
      <div className="grid grid-cols-[2fr_3fr] gap-3">
        <select key={`day${day}`} name="day" aria-label={t.customer.day} aria-invalid={error ? true : undefined} defaultValue={day} className={select}>
          <option value="">{t.customer.day}</option>
          {Array.from({ length: 31 }, (_, i) => (
            <option key={i}>{i + 1}</option>
          ))}
        </select>
        <select key={`month${month}`} name="month" aria-label={t.customer.month} aria-invalid={error ? true : undefined} defaultValue={month} className={select}>
          <option value="">{t.customer.month}</option>
          {t.customer.months.map((name, i) => (
            <option key={name} value={i + 1}>
              {name}
            </option>
          ))}
        </select>
      </div>
      <p id={id} role={error ? "alert" : undefined} className={`mt-1.5 text-sm ${error ? "font-semibold text-danger" : "text-muted"}`}>
        {error ?? t.customer.birthdayNote}
      </p>
    </fieldset>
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
