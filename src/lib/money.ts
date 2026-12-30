/** "22", "22.5" or "22,50" to cents. Undefined when it is not an amount between 0.01 and 1,000. */
export function readCents(typed: string) {
  const match = /^(\d{1,4})(?:[.,](\d{1,2}))?$/.exec(typed.trim().replace(/^€\s*/, ""));
  if (!match) return undefined;
  const cents = Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  return cents >= 1 && cents <= 100_000 ? cents : undefined;
}

export const amount = (cents: number) => (cents / 100).toFixed(cents % 100 ? 2 : 0);
export const money = (cents: number, currency = "EUR") =>
  new Intl.NumberFormat("en-IE", { style: "currency", currency, minimumFractionDigits: cents % 100 ? 2 : 0 }).format(cents / 100);
