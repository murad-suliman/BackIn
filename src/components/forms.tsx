"use client";
import { useActionState } from "react";
import { createShop, requestInviteCode, signIn, signUp, updateShop, type FormState } from "@/app/actions";
import { t } from "@/messages/en";
import { CodeFlow } from "./code-flow";
import { Field, Problem, Submit } from "./form";

export const SignUpForm = () => (
  <CodeFlow action={signUp} submit={t.signup.submit}>
    {(v) => (
      <>
        <Field label={t.signup.email} name="email" type="email" autoComplete="email" defaultValue={v.email} />
        <Field label={t.signup.mobile} name="mobile" type="tel" autoComplete="tel" defaultValue={v.mobile} />
      </>
    )}
  </CodeFlow>
);

export const SignInForm = () => (
  <CodeFlow action={signIn} submit={t.login.submit}>
    {(v) => (
      <>
        <Field label={t.login.identifier} name="identifier" autoComplete="username" autoCapitalize="none" defaultValue={v.identifier} />
        <p className="text-sm text-muted">{t.login.hint}</p>
      </>
    )}
  </CodeFlow>
);

export const JoinForm = ({ token, phone }: { token: string; phone: string }) => (
  <CodeFlow action={requestInviteCode.bind(null, token)} submit={t.join.submit} inviteToken={token}>
    {() => <Field label={t.join.mobile} type="tel" value={phone} readOnly />}
  </CodeFlow>
);

type Shop = { id: string; name: string; address: string; phone: string };

export function ShopForm({ shop, mobile, live }: { shop?: Shop; mobile?: string; live?: boolean }) {
  const [state, save] = useActionState<FormState, FormData>(shop ? updateShop.bind(null, shop.id) : createShop, {});
  const v: Record<string, string | undefined> = state.values ?? shop ?? { mobile };
  return (
    <form action={save} className="flex flex-col gap-4" noValidate>
      <Field label={t.setup.name} name="name" autoComplete="organization" maxLength={80} defaultValue={v.name} />
      <Field label={t.setup.address} name="address" autoComplete="street-address" maxLength={200} defaultValue={v.address} />
      <Field label={t.setup.phone} name="phone" type="tel" defaultValue={v.phone} />
      {!shop &&
        (mobile ? (
          <input type="hidden" name="mobile" value={mobile} />
        ) : (
          <Field label={t.setup.mobile} name="mobile" type="tel" autoComplete="tel" defaultValue={v.mobile} />
        ))}
      <Problem>{state.error}</Problem>
      {state.ok && <p role="status">{t.details.saved}</p>}
      <Submit>{live ? t.details.submit : t.steps.next}</Submit>
    </form>
  );
}

