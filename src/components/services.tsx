"use client";
import { useActionState, useState } from "react";
import { saveServices } from "@/app/actions";
import { t } from "@/messages/en";
import { Problem, Submit } from "./form";

type Row = { name: string; price: string };
const box = "min-h-13 w-full rounded-xl border border-[#8a919e] bg-white px-3.5 text-[17px]";

export function ServicesForm({ shopId, saved, live }: { shopId: string; saved: Row[]; live: boolean }) {
  const [rows, setRows] = useState(saved);
  const [state, save] = useActionState(saveServices.bind(null, shopId), {});
  const change = (at: number, part: Partial<Row>) => setRows(rows.map((row, i) => (i === at ? { ...row, ...part } : row)));
  return (
    <form action={save} className="flex flex-col gap-4" noValidate>
      <p>{t.services.lead}</p>
      {rows.map((row, i) => (
        <div key={i} className="grid grid-cols-[1fr_7rem] gap-2">
          <input name="name" aria-label={t.services.name(i + 1)} maxLength={80} value={row.name} onChange={(e) => change(i, { name: e.target.value })} className={box} />
          <input name="price" aria-label={t.services.price(i + 1)} inputMode="decimal" placeholder="€" value={row.price} onChange={(e) => change(i, { price: e.target.value })} className={box} />
        </div>
      ))}
      {rows.length < 20 && (
        <button type="button" className="btn-link self-start" onClick={() => setRows([...rows, { name: "", price: "" }])}>
          {t.services.another}
        </button>
      )}
      <Problem>{state.error}</Problem>
      {state.ok && <p role="status">{t.services.saved}</p>}
      <Submit>{live ? t.services.submit : t.steps.next}</Submit>
    </form>
  );
}
