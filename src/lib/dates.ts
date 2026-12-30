/** "2026-12-30" as "30 Dec 2026". The day is already the shop's own, so no time zone may move it. */
export const showDay = (day: string) =>
  new Intl.DateTimeFormat("en-IE", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${day}T12:00:00Z`));

export const showTime = (at: string | Date, timeZone?: string) =>
  new Intl.DateTimeFormat("en-IE", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone }).format(new Date(at));
