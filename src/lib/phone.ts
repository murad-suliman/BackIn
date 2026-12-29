import { parsePhoneNumberFromString } from "libphonenumber-js/max";

/** Returns +353… or null. Local numbers are read as Irish, the only launch country. */
export function parsePhone(text: string, { mobile = false } = {}): string | null {
  const phone = parsePhoneNumberFromString(text, "IE");
  if (!phone?.isValid()) return null;
  const type = phone.getType();
  if (mobile && type !== "MOBILE" && type !== "FIXED_LINE_OR_MOBILE") return null;
  return phone.number;
}

export const showPhone = (e164: string) => parsePhoneNumberFromString(e164)?.formatInternational() ?? e164;
