import { renderSVG } from "uqr";
import { brand } from "@/lib/color";
import { t } from "@/messages/en";
import { initials } from "./ui";

const Badge = ({ name, color }: { name: string; color: string }) => {
  const { background, color: text } = brand(color);
  return (
    <span aria-hidden="true" className="grid size-10.5 shrink-0 place-items-center rounded-xl font-head font-bold" style={{ background: text, color: background }}>
      {initials(name)}
    </span>
  );
};

/** The top of every page a customer sees: the shop's name in the shop's colour. */
export const ShopHeader = ({ name, color, children }: { name: string; color: string; children?: React.ReactNode }) => (
  <header className="flex flex-col gap-3.5 px-5 py-6" style={brand(color)}>
    <p className="flex items-center gap-3 font-head font-semibold">
      <Badge name={name} color={color} />
      <span className="min-w-0 break-words">{name}</span>
    </p>
    {children}
  </header>
);

/** Even rows where possible: 6 in one row, 8 as 4 + 4, 10 as 5 + 5. */
const columns = (n: number) => (n <= 6 ? n : Math.ceil(n / 2));

type Card = { name: string; color: string; stamps: number; needed: number; reward: string };

export function LoyaltyCard({ name, color, stamps, needed, reward }: Card) {
  const { background, color: text } = brand(color);
  return (
    <section className="flex flex-col gap-4.5 rounded-[20px] p-5 shadow-[inset_0_0_0_1px_rgba(0,0,0,.1)]" style={{ background, color: text }}>
      <p className="flex items-center gap-3 font-head text-[19px] font-bold">
        <Badge name={name} color={color} />
        <span className="min-w-0 break-words">{name}</span>
      </p>
      <ol aria-label={t.card.stamps(stamps, needed)} className="grid gap-2.5" style={{ gridTemplateColumns: `repeat(${columns(needed)}, minmax(0, 1fr))` }}>
        {Array.from({ length: needed }, (_, i) => (
          <li
            key={i}
            aria-hidden="true"
            className="grid aspect-square place-items-center rounded-full border-2 font-semibold"
            style={i < stamps ? { background: text, color: background, borderColor: text } : { borderStyle: "dashed", borderColor: text }}
          >
            {i < stamps ? "✓" : i + 1}
          </li>
        ))}
      </ol>
      <p className="flex justify-between gap-3">
        <strong className="font-semibold">{reward}</strong>
        <span className="shrink-0">{t.card.left(Math.max(needed - stamps, 0))}</span>
      </p>
    </section>
  );
}

export const qrImage = (value: string) => `data:image/svg+xml,${encodeURIComponent(renderSVG(value, { border: 2 }))}`;

export const Unavailable = () => (
  <div className="flex grow flex-col gap-4 bg-white p-5 pt-12">
    <h1 className="text-2xl font-bold">{t.customer.unavailableTitle}</h1>
    <p>{t.customer.unavailable}</p>
  </div>
);
