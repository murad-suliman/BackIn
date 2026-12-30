/** What the scan page keeps and sends. Runs in the browser. */

export type Service = { id: string; name: string; price_cents: number };
export type Reward = { id: string; name: string };
export type TillCard = {
  id: string;
  name: string;
  stamps: number;
  needed: number;
  reward: string;
  stampedToday: boolean;
  checkBy: "phone" | "email";
  last: { on: string; service: string } | null;
  rewards: Reward[];
};
export type Reply = { status?: string; card?: TillCard; earned?: string | null; at?: string; by?: string; to?: string; message?: string };

/** Null means the internet is gone. Anything the server says, good or bad, is a reply. */
export async function ask<T = Reply>(body: Record<string, unknown>): Promise<T | null> {
  try {
    const response = await fetch("/api/till", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(8000),
    });
    return (await response.json()) as T;
  } catch {
    return null;
  }
}

/** The personal code: 32 hex characters. Anything else is some other QR code. */
export const isPersonalCode = (text: string) => /^[0-9A-F]{32}$/.test(text);

export type Refusal = "already_today" | "too_old" | "other";
/** No name and no balance: only the scanned code and what was sold. `why` is set once the server refused it. */
export type Waiting = { visitId: string; code: string; serviceId: string; service: string; cents: number; at: string; why?: Refusal };

const key = (shopId: string, memberId: string) => `backin.waiting.${shopId}.${memberId}`;

export function readWaiting(shopId: string, memberId: string): Waiting[] {
  try {
    return JSON.parse(localStorage.getItem(key(shopId, memberId)) ?? "[]");
  } catch {
    return [];
  }
}
const write = (shopId: string, memberId: string, list: Waiting[]) => localStorage.setItem(key(shopId, memberId), JSON.stringify(list));

export const addWaiting = (shopId: string, memberId: string, visit: Waiting) =>
  write(shopId, memberId, [...readWaiting(shopId, memberId).filter((w) => w.visitId !== visit.visitId), visit]);
export const dropWaiting = (shopId: string, memberId: string, visitId: string) =>
  write(shopId, memberId, readWaiting(shopId, memberId).filter((w) => w.visitId !== visitId));

/** Sends what waits, oldest first. A visit leaves the phone only after the server has answered for it. */
export async function sendWaiting(shopId: string, memberId: string): Promise<"done" | "offline" | "signed_out"> {
  for (const w of readWaiting(shopId, memberId).filter((w) => !w.why)) {
    const { visitId, code, serviceId, cents, at } = w;
    const reply = await ask({ op: "late-visit", shopId, visitId, code, serviceId, cents, at });
    if (reply?.status === "signed_out") return "signed_out";
    if (!reply || reply.status === "failed") return "offline";
    if (reply.status === "stamped") dropWaiting(shopId, memberId, visitId);
    else addWaiting(shopId, memberId, { ...w, why: reply.status === "already_today" || reply.status === "too_old" ? reply.status : "other" });
  }
  return "done";
}
