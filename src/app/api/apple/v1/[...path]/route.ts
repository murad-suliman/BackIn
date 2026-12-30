import type { NextRequest } from "next/server";
import { z } from "zod";
import { walletCard } from "@/lib/customer";
import { guest } from "@/lib/supabase";
import { applePass } from "@/lib/wallet/apple";
import { appleConfig } from "@/lib/wallet/config";

/*
 * The web service iPhones call to keep a pass up to date. The addresses are Apple's:
 *   POST, DELETE  devices/{device}/registrations/{passType}/{card}
 *   GET           devices/{device}/registrations/{passType}?passesUpdatedSince={tag}
 *   GET           passes/{passType}/{card}
 *   POST          log
 */
const status = (code: number) => new Response(null, { status: code });
const tokenOf = (request: NextRequest) => /^ApplePass (.+)$/.exec(request.headers.get("authorization") ?? "")?.[1] ?? "";
const isId = (value?: string) => z.uuid().safeParse(value).success;
const mine = (passType?: string) => passType !== undefined && appleConfig()?.APPLE_PASS_TYPE_ID === passType;

type Context = RouteContext<"/api/apple/v1/[...path]">;

export async function POST(request: NextRequest, { params }: Context) {
  const { path } = await params;
  if (path.length === 1 && path[0] === "log") {
    const body = z.object({ logs: z.array(z.string()).max(50) }).safeParse(await request.json().catch(() => null));
    // Hides card tokens, in case a phone repeats an address or header.
    for (const line of body.data?.logs ?? []) console.warn("iphone", line.slice(0, 300).replace(/[0-9a-f]{20,}/gi, "…"));
    return status(200);
  }
  const [devices, device, registrations, passType, card] = path;
  if (path.length !== 5 || devices !== "devices" || registrations !== "registrations" || !mine(passType) || !isId(card)) return status(404);
  const body = z.object({ pushToken: z.string().regex(/^[0-9a-f]{1,200}$/i) }).safeParse(await request.json().catch(() => null));
  if (!body.success) return status(400);
  const { data, error } = await guest().rpc("apple_register", { p_card_id: card, p_token: tokenOf(request), p_device: device, p_push_token: body.data.pushToken });
  if (error) return status(500);
  return status(data === "created" ? 201 : data === "exists" ? 200 : 401);
}

export async function DELETE(request: NextRequest, { params }: Context) {
  const { path } = await params;
  const [devices, device, registrations, passType, card] = path;
  if (path.length !== 5 || devices !== "devices" || registrations !== "registrations" || !mine(passType) || !isId(card)) return status(404);
  const { data, error } = await guest().rpc("apple_unregister", { p_card_id: card, p_token: tokenOf(request), p_device: device });
  return status(error ? 500 : data ? 200 : 401);
}

export async function GET(request: NextRequest, { params }: Context) {
  const { path } = await params;
  const config = appleConfig();
  if (path.length === 4 && path[0] === "devices" && path[2] === "registrations" && mine(path[3])) {
    const since = z.iso.datetime({ offset: true }).safeParse(request.nextUrl.searchParams.get("passesUpdatedSince"));
    const { data, error } = await guest().rpc("apple_changed", { p_device: path[1], p_since: since.data ?? null });
    if (error) return status(500);
    const cards = data as { card_id: string; changed_at: string }[];
    if (!cards.length) return status(204);
    // The latest change is the tag the phone sends next time. Compared as text: a Date would drop the microseconds.
    const lastUpdated = cards.map((c) => c.changed_at).sort().at(-1);
    return Response.json({ serialNumbers: cards.map((c) => c.card_id), lastUpdated });
  }
  if (path.length === 3 && path[0] === "passes" && mine(path[1])) {
    const token = tokenOf(request);
    const card = await walletCard(token);
    if (!config || !card || card.id !== path[2]) return status(401);
    // HTTP dates have whole seconds. Rounding up means a change within the same second is never missed for good.
    const changed = Math.ceil(Date.parse(card.changedAt) / 1000) * 1000;
    if (Date.parse(request.headers.get("if-modified-since") ?? "") >= changed && Date.now() > changed) return status(304);
    return new Response(new Uint8Array(await applePass(config, card, token)), {
      headers: { "Content-Type": "application/vnd.apple.pkpass", "Last-Modified": new Date(changed).toUTCString(), "Cache-Control": "no-store" },
    });
  }
  return status(404);
}
