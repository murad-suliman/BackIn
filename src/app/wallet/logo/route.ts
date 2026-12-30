import { z } from "zod";
import { logoImage } from "@/lib/wallet/images";

const Query = z.object({ c: z.string().regex(/^[0-9a-f]{6}$/i), t: z.string().min(1).max(4) });

export function GET(request: Request) {
  const { data } = Query.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!data) return new Response(null, { status: 404 });
  return logoImage(`#${data.c}`, data.t, 660);
}
