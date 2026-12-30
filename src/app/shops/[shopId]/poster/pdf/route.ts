import { requireMember } from "@/lib/access";
import { joinLink, joinPage } from "@/lib/customer";
import { posterPdf } from "@/lib/poster";

export async function GET(_: Request, { params }: RouteContext<"/shops/[shopId]/poster/pdf">) {
  const { client, shop } = await requireMember((await params).shopId, "owner");
  const { data, error } = await client.from("shops").select("join_code").eq("id", shop.id).single();
  if (error) throw error;
  const offer = await joinPage(data.join_code);
  if (!offer) return new Response(null, { status: 404 }); // not published
  return new Response(new Uint8Array(await posterPdf(offer, joinLink(data.join_code))), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": 'attachment; filename="backin-poster.pdf"', "Cache-Control": "no-store" },
  });
}
