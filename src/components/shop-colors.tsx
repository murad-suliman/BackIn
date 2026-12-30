import type { CSSProperties } from "react";
import { accent } from "@/lib/color";

/** Customer pages belong to the shop, so its colour replaces BackIn's navy inside them. */
export function ShopColors({ color, children }: { color?: string; children: React.ReactNode }) {
  if (!color) return children;
  return (
    <div className="contents" style={{ "--color-navy": accent(color) } as CSSProperties}>
      {children}
    </div>
  );
}
