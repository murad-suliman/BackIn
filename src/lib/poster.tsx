import "server-only";
import { ImageResponse } from "next/og";
import { PDFDocument } from "pdf-lib";
import { renderSVG } from "uqr";
import { initials } from "@/components/ui";
import { t } from "@/messages/en";
import { brand } from "./color";
import { logoData, type JoinPage } from "./customer";

const [WIDTH, HEIGHT] = [1654, 2339]; // A4 at 200 dots per inch

/** One A4 page. It is drawn as a picture, so any letter in a shop's name prints the way it looks on the card. */
export async function posterPdf(shop: JoinPage, link: string) {
  const { background, color } = brand(shop.color);
  const logo = await logoData(shop.logo);
  const qr = `data:image/svg+xml;base64,${Buffer.from(renderSVG(link, { border: 2, ecc: "M" })).toString("base64")}`;
  const picture = new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", alignItems: "center", background: "#ffffff", color: "#14161b" }}>
        <div style={{ width: "100%", height: 900, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "0 120px", background, color, textAlign: "center" }}>
          {logo ? (
            <img src={logo} width={220} height={220} style={{ borderRadius: 40 }} />
          ) : (
            <div style={{ width: 220, height: 220, borderRadius: 40, display: "flex", alignItems: "center", justifyContent: "center", background: color, color: background, fontSize: 96 }}>{initials(shop.shop_name)}</div>
          )}
          <div style={{ display: "flex", marginTop: 44, fontSize: shop.shop_name.length > 24 ? 60 : 84 }}>{shop.shop_name}</div>
          <div style={{ display: "flex", marginTop: 36, fontSize: shop.reward.length > 24 ? 72 : 96 }}>{t.customer.headline(shop.stamps_needed, shop.reward)}</div>
        </div>
        <img src={qr} width={960} height={960} style={{ marginTop: 60 }} />
        <div style={{ display: "flex", marginTop: 20, fontSize: 84 }}>{t.poster.scan}</div>
        <div style={{ display: "flex", marginTop: 20, fontSize: 48, color: "#555b67" }}>{t.poster.noApp}</div>
        <div style={{ display: "flex", marginTop: 60, fontSize: 34, color: "#555b67" }}>{t.poster.by}</div>
      </div>
    ),
    { width: WIDTH, height: HEIGHT },
  );
  const pdf = await PDFDocument.create();
  pdf.setTitle(`${shop.shop_name}: ${t.poster.title}`);
  const page = pdf.addPage([595.28, 841.89]);
  page.drawImage(await pdf.embedPng(await picture.arrayBuffer()), { x: 0, y: 0, width: page.getWidth(), height: page.getHeight() });
  return pdf.save();
}
