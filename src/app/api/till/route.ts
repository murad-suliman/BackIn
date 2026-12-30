import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { readContact } from "@/lib/join-form";
import { supabase } from "@/lib/supabase";
import { updateWallets } from "@/lib/wallet/update";

/*
 * Everything the scan page asks for. A route and not server actions: the page also runs from the phone's cache without
 * internet, and the addresses of server actions change with every release.
 */

const uuid = z.uuid();
const approval = { reason: z.string().trim().min(1).max(80).optional(), pin: z.string().max(10).optional() };
const visit = { visitId: uuid, serviceId: uuid, cents: z.int().min(1).max(100_000) };
const Request = z.discriminatedUnion("op", [
  z.object({ op: z.literal("open"), shopId: uuid, code: z.string().max(64) }),
  z.object({ op: z.literal("find"), shopId: uuid, contact: z.string().max(254) }),
  z.object({ op: z.literal("visit"), cardId: uuid, ...visit, ...approval }),
  // A visit that waited on the phone. It only knows the scanned code.
  z.object({ op: z.literal("late-visit"), shopId: uuid, code: z.string().max(64), at: z.iso.datetime(), ...visit }),
  z.object({ op: z.literal("send-code"), rewardId: uuid }),
  z.object({ op: z.literal("redeem"), visitId: uuid, rewardId: uuid, check: z.string().max(10).optional(), ...approval }),
]);

type Client = Awaited<ReturnType<typeof supabase>>;

async function run(client: Client, r: z.infer<typeof Request>) {
  switch (r.op) {
    case "open":
      return client.rpc("open_card", { p_shop_id: r.shopId, p_code: r.code });
    case "find": {
      const { contact, error } = readContact(r.contact.trim());
      if (!contact) return { data: { status: "invalid", message: error }, error: null };
      return client.rpc("find_card", { p_shop_id: r.shopId, p_contact: contact });
    }
    case "visit":
      return client.rpc("record_visit", {
        p_visit_id: r.visitId, p_card_id: r.cardId, p_service_id: r.serviceId, p_amount_cents: r.cents, p_reason: r.reason ?? null, p_pin: r.pin ?? null,
      });
    case "late-visit": {
      const card = await client.rpc("open_card", { p_shop_id: r.shopId, p_code: r.code });
      if (card.error || !card.data) return card;
      return client.rpc("record_visit", {
        p_visit_id: r.visitId, p_card_id: card.data.id, p_service_id: r.serviceId, p_amount_cents: r.cents, p_visited_at: r.at,
      });
    }
    case "send-code":
      return client.rpc("send_reward_code", { p_reward_id: r.rewardId });
    case "redeem":
      return client.rpc("redeem_reward", {
        p_visit_id: r.visitId, p_reward_id: r.rewardId, p_check: r.check ?? null, p_reason: r.reason ?? null, p_pin: r.pin ?? null,
      });
  }
}

const answer = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(request: NextRequest) {
  // Only our own pages may use a barber's session.
  const origin = request.headers.get("origin");
  if (!origin || new URL(origin).host !== request.headers.get("host")) return answer({ status: "not_allowed" }, 403);
  const parsed = Request.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return answer({ status: "bad_request" }, 400);
  const client = await supabase();
  if (!(await client.auth.getClaims()).data) return answer({ status: "signed_out" }, 401);
  const { data, error } = await run(client, parsed.data);
  if (error) {
    if (error.message === "search_limit" || error.message === "not_allowed") return answer({ status: error.message }, 403);
    console.error("till", parsed.data.op, error.code, error.message);
    return answer({ status: "failed" }, 500);
  }
  if ("visitId" in parsed.data && (data?.status === "stamped" || data?.status === "used")) updateWallets(client, parsed.data.visitId);
  return answer(data ?? { status: "not_found" });
}
