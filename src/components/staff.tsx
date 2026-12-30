"use client";
import { useActionState, useState } from "react";
import { createInvite, endAccess, setOwnerPin } from "@/app/actions";
import { t } from "@/messages/en";
import { Field, Problem, Submit } from "./form";

/** One tap selects the whole value. */
export const CopyField = ({ label, value }: { label: string; value: string }) => (
  <Field label={label} value={value} readOnly onFocus={(e) => e.target.select()} />
);

export function InviteForm({ shopId }: { shopId: string }) {
  const [state, create] = useActionState(createInvite.bind(null, shopId), {});
  return (
    <>
      {state.invite && (
        <section className="card flex flex-col gap-3" role="status">
          <h2 className="font-semibold">{t.staff.ready(state.invite.name)}</h2>
          <a className="btn" href={state.invite.whatsapp} target="_blank" rel="noreferrer">
            {t.staff.whatsapp}
          </a>
          <CopyField label={t.staff.link} value={state.invite.link} />
          <p className="text-sm text-muted">{t.staff.once}</p>
        </section>
      )}
      <form action={create} className="card flex flex-col gap-4" noValidate>
        <Field label={t.staff.name} name="name" maxLength={80} autoComplete="off" defaultValue={state.values?.name} />
        <Field label={t.staff.mobile} name="mobile" type="tel" autoComplete="off" defaultValue={state.values?.mobile} />
        <Problem>{state.error}</Problem>
        <Submit className="btn btn-plain">{t.staff.submit}</Submit>
      </form>
    </>
  );
}

export function PinForm({ shopId, isSet }: { shopId: string; isSet: boolean }) {
  const [state, save] = useActionState(setOwnerPin.bind(null, shopId), {});
  return (
    <form action={save} className="card flex flex-col gap-4" noValidate>
      <h2 className="font-semibold">{t.pin.title}</h2>
      <p>{t.pin.lead}</p>
      <p className="text-sm text-muted">{isSet ? t.pin.set : t.pin.none}</p>
      <Field label={t.pin.label} name="pin" type="password" inputMode="numeric" autoComplete="off" maxLength={4} error={state.error} />
      {state.ok && <p role="status">{t.pin.saved}</p>}
      <Submit className="btn btn-plain">{t.pin.submit}</Submit>
    </form>
  );
}

/** Removing a barber asks once. Cancelling an unused invite does not, because it is easy to redo. */
export function EndAccess({ kind, id, name }: { kind: "member" | "invite"; id: string; name: string }) {
  const [asking, setAsking] = useState(false);
  const [state, end] = useActionState(endAccess.bind(null, kind, id), {});
  if (kind === "member" && !asking) {
    return (
      <button className="btn-link" onClick={() => setAsking(true)} aria-label={`${t.staff.remove} ${name}`}>
        {t.staff.remove}
      </button>
    );
  }
  return (
    <form action={end} className={kind === "member" ? "basis-full" : ""}>
      {kind === "member" ? (
        <div className="flex flex-col gap-2 pb-2">
          <p>{t.staff.confirmRemove(name)}</p>
          <Submit className="btn bg-danger">{t.staff.remove}</Submit>
          <button type="button" className="btn btn-plain" onClick={() => setAsking(false)}>
            {t.staff.keep}
          </button>
        </div>
      ) : (
        <Submit className="btn-link">{t.staff.cancel}</Submit>
      )}
      <Problem>{state.error}</Problem>
    </form>
  );
}
