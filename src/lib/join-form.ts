import { z } from "zod";
import { t } from "@/messages/en";
import { parsePhone } from "./phone";

/** What the join form holds. It travels through the browser, so it is checked again with the code. */
export type Joining = { name: string; contact: string; agreed: boolean };
export type JoinErrors = { name?: string; contact?: string };

export const isEmail = (contact: string) => contact.includes("@");

function readContact(typed: string) {
  if (isEmail(typed)) {
    const email = z.email().max(254).safeParse(typed.toLowerCase());
    return email.success ? { contact: email.data } : { error: t.errors.email };
  }
  if (!/\d/.test(typed) || /\p{L}/u.test(typed)) return { error: t.errors.contact };
  const contact = parsePhone(typed, { mobile: true });
  return contact ? { contact } : { error: t.errors.mobile };
}

/** One field takes a mobile or an email. What was typed decides where the code goes. */
export function readJoin(values: Joining): { ok: { name: string; contact: string }; errors?: undefined } | { ok?: undefined; errors: JoinErrors } {
  const name = values.name.trim().replace(/\s+/g, " ");
  const goodName = name.length <= 80 && !/\d/.test(name) && (name.match(/\p{L}/gu)?.length ?? 0) >= 2;
  const { contact, error } = readContact(values.contact.trim());
  if (goodName && contact) return { ok: { name, contact } };
  return { errors: { ...(!goodName && { name: t.errors.fullName }), ...(error && { contact: error }) } };
}

/** The address looked right, but the message could not be sent to it. */
export function sendProblem(contact: string, error: { status?: number }) {
  if (error.status === 429) return t.errors.wait;
  return isEmail(contact) ? t.errors.sendEmail : t.errors.sendMobile;
}
