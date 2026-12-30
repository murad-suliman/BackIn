"use client";
import { useActionState, useRef } from "react";
import { verifyCode, type CodeState, type FormState } from "@/app/actions";
import { t } from "@/messages/en";
import { Field, Problem, Submit } from "./form";

/** For owners and barbers. Step 1 is whatever form is passed in. Step 2 is the code. */
export function CodeFlow({
  action,
  submit,
  inviteToken = null,
  children,
}: {
  action: (state: CodeState, form: FormData) => Promise<CodeState>;
  submit: string;
  inviteToken?: string | null;
  children: (values: Record<string, string>) => React.ReactNode;
}) {
  const [state, send] = useActionState(action, {});
  if (state.sentTo) {
    return (
      <CodeStep verify={verifyCode.bind(null, state.sentTo, inviteToken)} sent={t.code.sent(state.sentTo)}>
        <button type="button" className="btn-link" onClick={() => location.reload()}>
          {t.code.change}
        </button>
      </CodeStep>
    );
  }
  return (
    <form action={send} className="flex flex-col gap-4" noValidate>
      {children(state.values ?? {})}
      <Problem>{state.error}</Problem>
      <Submit>{submit}</Submit>
    </form>
  );
}

/** Sends itself after the last digit. `children` are the ways out of it. */
export function CodeStep({
  verify,
  sent,
  children,
}: {
  verify: (state: FormState, form: FormData) => Promise<FormState>;
  sent: string;
  children: React.ReactNode;
}) {
  const [state, send, pending] = useActionState(verify, {});
  const form = useRef<HTMLFormElement>(null);
  return (
    <form ref={form} action={send} className="flex flex-col gap-4">
      <h2 className="text-lg font-semibold">{t.code.title}</h2>
      <p>{sent}</p>
      <Field
        label={t.code.label}
        name="code"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9]{6}"
        maxLength={6}
        autoFocus
        readOnly={pending}
        onChange={(e) => e.target.value.length === 6 && form.current?.requestSubmit()}
      />
      <p className="text-sm text-muted">{t.code.auto}</p>
      <Problem>{state.error}</Problem>
      <Submit>{t.code.submit}</Submit>
      {children}
    </form>
  );
}
