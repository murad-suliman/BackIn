import "server-only";
import { connect } from "node:http2";
import { PKPass } from "passkit-generator";
import { initials } from "@/components/ui";
import { brand } from "@/lib/color";
import { logoData } from "@/lib/customer";
import { env } from "@/lib/env";
import { t } from "@/messages/en";
import { APPLE_G4 } from "./apple-g4";
import { readyText, type appleConfig, type WalletCard } from "./config";
import { logoImage, stampsImage } from "./images";

type Config = NonNullable<ReturnType<typeof appleConfig>>;
const rgb = (hex: string) => `rgb(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(", ")})`;
const png = async (image: Response) => Buffer.from(await image.arrayBuffer());

/** The pass file. `token` is the card's secret link; the iPhone sends it back when it asks for an update. */
export async function applePass(config: Config, card: WalletCard, token: string) {
  const { background, color: text } = brand(card.color);
  const letters = initials(card.shop);
  const own = await logoData(card.logo);
  const [icon, icon2, icon3, logo2, logo3, strip2, strip3] = await Promise.all([
    png(logoImage(card.color, letters, 29, false, own)),
    png(logoImage(card.color, letters, 58, false, own)),
    png(logoImage(card.color, letters, 87, false, own)),
    png(logoImage(card.color, letters, 100, true, own)),
    png(logoImage(card.color, letters, 150, true, own)),
    png(stampsImage(card.color, card.stamps, card.needed, 750, 288)),
    png(stampsImage(card.color, card.stamps, card.needed, 1125, 432)),
  ]);
  const link = `${env().APP_URL}/c/${token}`;
  const pass = {
    formatVersion: 1,
    passTypeIdentifier: config.APPLE_PASS_TYPE_ID,
    teamIdentifier: config.APPLE_TEAM_ID,
    serialNumber: card.id,
    organizationName: card.shop,
    description: t.wallet.description(card.shop),
    logoText: card.shop,
    backgroundColor: rgb(background),
    foregroundColor: rgb(text),
    labelColor: rgb(text),
    sharingProhibited: true,
    webServiceURL: `${env().APP_URL}/api/apple`,
    authenticationToken: token,
    barcodes: [{ format: "PKBarcodeFormatQR", message: card.code!, messageEncoding: "iso-8859-1", altText: t.card.show }],
    storeCard: {
      // changeMessage is the text on the lock screen when the value changes. Only about this card, never marketing.
      headerFields: [{ key: "stamps", label: t.wallet.stamps, value: `${card.stamps}/${card.needed}`, changeMessage: t.wallet.stampsChanged }],
      secondaryFields: [
        { key: "reward", label: t.wallet.reward, value: card.reward },
        { key: "ready", label: t.wallet.ready, value: readyText(card), ...(card.ready.length > 0 && { changeMessage: t.wallet.readyChanged }) },
      ],
      backFields: [
        { key: "link", label: t.wallet.more, value: link },
        { key: "by", label: t.wallet.about, value: t.wallet.aboutText(card.shop) },
      ],
    },
  };
  return new PKPass(
    {
      "pass.json": Buffer.from(JSON.stringify(pass)),
      "icon.png": icon, "icon@2x.png": icon2, "icon@3x.png": icon3,
      "logo@2x.png": logo2, "logo@3x.png": logo3, "strip@2x.png": strip2, "strip@3x.png": strip3,
    },
    { wwdr: APPLE_G4, signerCert: config.APPLE_PASS_CERT, signerKey: config.APPLE_PASS_KEY },
  ).getAsBuffer();
}

/** Tells iPhones that a pass changed. The message is empty: each phone then asks our web service for the new pass. */
export function pushToIphones(config: Config, tokens: string[]) {
  return new Promise<void>((done) => {
    const session = connect(config.APPLE_PUSH_URL, { cert: config.APPLE_PASS_CERT, key: config.APPLE_PASS_KEY });
    const stop = (problem?: string) => {
      if (problem) console.error("apple push", problem);
      clearTimeout(timer);
      session.close();
      done();
    };
    const timer = setTimeout(() => {
      session.destroy();
      stop("timeout");
    }, 8000);
    session.on("error", (error) => stop(error.message));
    let left = tokens.length;
    for (const token of tokens) {
      const request = session.request({ ":method": "POST", ":path": `/3/device/${token}`, "apns-topic": config.APPLE_PASS_TYPE_ID });
      request.on("response", (headers) => {
        // 410: the pass was removed from that phone. Apple also tells our web service.
        if (headers[":status"] !== 200 && headers[":status"] !== 410) console.error("apple push", headers[":status"]);
      });
      request.on("error", () => {}); // the session's error says it
      request.on("close", () => --left === 0 && stop());
      request.resume();
      request.end("{}");
    }
  });
}
