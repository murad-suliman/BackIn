import { z } from "zod";
import { logoPicture } from "@/lib/customer";

export async function GET(_: Request, { params }: RouteContext<"/logo/[id]">) {
  const { id } = await params;
  const jpeg = z.uuid().safeParse(id).success && (await logoPicture(id));
  if (!jpeg) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(jpeg), {
    headers: { "Content-Type": "image/jpeg", "Cache-Control": "public, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff" },
  });
}
