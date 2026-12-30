"use client";
import { useActionState, useState } from "react";
import { reverseVisit } from "@/app/actions";
import { t } from "@/messages/en";
import { Problem, Submit } from "./form";
import { Choices } from "./offer";

export function Reverse({ id, kind }: { id: string; kind: "paid" | "reward" }) {
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState("");
  const [state, reverse] = useActionState(reverseVisit.bind(null, id), {});
  if (!asking) {
    return (
      <button type="button" className="btn-link self-start" onClick={() => setAsking(true)}>
        {t.visits.reverse}
      </button>
    );
  }
  return (
    <form action={reverse} className="flex flex-col gap-3 pt-2">
      <h2 className="font-semibold">{t.visits.title}</h2>
      <p>{t.visits[kind]}</p>
      <Choices label={t.visits.why} options={t.visits.reasons} value={reason} pick={setReason} />
      <input type="hidden" name="reason" value={reason} />
      {state.ask && (
        <>
          <p role="alert" className="font-semibold">
            {t.visits.used}
          </p>
          <input type="hidden" name="anyway" value="yes" />
        </>
      )}
      <Problem>{state.error}</Problem>
      <Submit className="btn bg-danger">{state.ask ? t.visits.anyway : t.visits.submit}</Submit>
      <button type="button" className="btn btn-plain" onClick={() => setAsking(false)}>
        {t.visits.keep}
      </button>
    </form>
  );
}
