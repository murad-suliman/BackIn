"use client";
import { useActionState, useRef, useState } from "react";
import { saveLook } from "@/app/actions";
import { FIRST_COLOR, PRESETS } from "@/lib/setup";
import { t } from "@/messages/en";
import { Problem, Submit } from "./form";
import { LoyaltyCard } from "./loyalty-card";

/** Any picture becomes a small square JPEG on a white background, on the phone. */
async function shrink(file: File) {
  const SIZE = 512;
  const image = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SIZE;
  const draw = canvas.getContext("2d")!;
  draw.fillStyle = "#ffffff";
  draw.fillRect(0, 0, SIZE, SIZE);
  const scale = SIZE / Math.max(image.width, image.height);
  const [w, h] = [image.width * scale, image.height * scale];
  draw.drawImage(image, (SIZE - w) / 2, (SIZE - h) / 2, w, h);
  return canvas.toDataURL("image/jpeg", 0.9);
}

type Card = { stamps: number; reward: string };

export function LookForm({ shop, card, live }: { shop: { id: string; name: string; color: string; logo_id: string | null }; card: Card; live: boolean }) {
  const [color, setColor] = useState(shop.color || FIRST_COLOR);
  const [logo, setLogo] = useState<string | null>(shop.logo_id);
  const [unreadable, setUnreadable] = useState(false);
  const [state, save] = useActionState(saveLook.bind(null, shop.id), {});
  const file = useRef<HTMLInputElement>(null);
  const change = logo === shop.logo_id ? "keep" : logo ? logo.split(",")[1]! : "";
  return (
    <form action={save} className="flex flex-col gap-5">
      <input type="hidden" name="color" value={color} />
      <input type="hidden" name="logo" value={change} />
      <LoyaltyCard name={shop.name} color={color} logo={logo} stamps={2} needed={card.stamps} reward={card.reward} />

      <div role="group" aria-label={t.look.color} className="flex flex-col gap-2.5">
        <p className="font-semibold">{t.look.color}</p>
        <div className="flex flex-wrap gap-3">
          {PRESETS.map((preset, i) => (
            <button
              key={preset}
              type="button"
              aria-label={t.look.presets[i]}
              aria-pressed={preset === color}
              onClick={() => setColor(preset)}
              className="size-12 cursor-pointer rounded-full border border-[#8a919e] aria-pressed:outline-3 aria-pressed:outline-offset-2 aria-pressed:outline-navy"
              style={{ background: preset }}
            />
          ))}
        </div>
        <label className="card flex items-center justify-between gap-3">
          <span className="font-semibold">{t.look.other}</span>
          <input type="color" value={color} onChange={(e) => setColor(e.target.value)} className="h-12 w-20 cursor-pointer rounded-xl border border-[#8a919e] bg-white p-1" />
        </label>
        <p className="text-sm text-muted">{t.look.readable}</p>
      </div>

      <div role="group" aria-label={t.look.logo} className="card flex flex-col gap-2">
        <p className="font-semibold">{t.look.logo}</p>
        <p className="text-sm text-muted">{t.look.noLogo}</p>
        <div className="flex gap-6">
          <button type="button" className="btn-link" onClick={() => file.current?.click()}>
            {logo ? t.look.replace : t.look.upload}
          </button>
          {logo && (
            <button type="button" className="btn-link" onClick={() => setLogo(null)}>
              {t.look.remove}
            </button>
          )}
        </div>
        {/* No name, so the original photo never leaves the phone. */}
        <input
          ref={file}
          type="file"
          accept="image/*"
          aria-label={t.look.file}
          className="sr-only"
          tabIndex={-1}
          onChange={async (e) => {
            const chosen = e.target.files?.[0];
            e.target.value = "";
            if (!chosen) return;
            const small = await shrink(chosen).catch(() => undefined);
            setUnreadable(!small);
            if (small) setLogo(small);
          }}
        />
      </div>
      <Problem>{unreadable ? t.errors.logo : state.error}</Problem>
      {state.ok && <p role="status">{t.details.saved}</p>}
      <Submit>{live ? t.details.submit : t.steps.next}</Submit>
    </form>
  );
}
