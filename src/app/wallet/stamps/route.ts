import { z } from "zod";
import { stampsImage } from "@/lib/wallet/images";

const Query = z.object({ c: z.string().regex(/^[0-9a-f]{6}$/i), s: z.coerce.number().int().min(0).max(20), n: z.coerce.number().int().min(1).max(20) });

/** Google fetches pictures by address. This one says nothing about whose card it is. */
export function GET(request: Request) {
  const { data } = Query.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!data) return new Response(null, { status: 404 });
  return stampsImage(`#${data.c}`, data.s, data.n, 1032, 336);
}
