import "server-only";
import { ImageResponse } from "next/og";
import { brand } from "@/lib/color";

/** The stamps as a picture, because neither wallet can draw them. */
export function stampsImage(color: string, stamps: number, needed: number, width: number, height: number) {
  const { background, color: text } = brand(color);
  const rows = needed <= 6 ? 1 : 2;
  const perRow = Math.ceil(needed / rows);
  const size = Math.floor(Math.min((width * 0.92) / perRow, (height * 0.9) / rows) * 0.86);
  const gap = Math.floor(size * 0.08);
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", background }}>
        {Array.from({ length: rows }, (_, row) => (
          <div key={row} style={{ display: "flex" }}>
            {Array.from({ length: Math.min(perRow, needed - row * perRow) }, (_, i) => {
              const at = row * perRow + i;
              const full = at < stamps;
              return (
                <div
                  key={i}
                  style={{
                    display: "flex", alignItems: "center", justifyContent: "center", width: size, height: size, margin: gap, borderRadius: size,
                    border: `${Math.max(2, Math.floor(size / 28))}px ${full ? "solid" : "dashed"} ${text}`, background: full ? text : background, color: full ? background : text,
                    fontSize: size * 0.4,
                  }}
                >
                  {full ? (
                    <svg width={size * 0.5} height={size * 0.5} viewBox="0 0 24 24" fill="none" stroke={background} strokeWidth="3.5">
                      <path d="M4 12.5l5.5 5.5L20 7" />
                    </svg>
                  ) : (
                    at + 1
                  )}
                </div>
              );
            })}
          </div>
        ))}
      </div>
    ),
    { width, height },
  );
}

/** The shop's own logo, or its initials. `inverted` is for a picture that sits on the shop's colour. */
export function logoImage(color: string, letters: string, size: number, inverted = false, own?: string) {
  const { background, color: text } = brand(color);
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", fontSize: size * 0.42, background: inverted ? text : background, color: inverted ? background : text }}>
        {own ? <img src={own} width={size} height={size} /> : letters}
      </div>
    ),
    { width: size, height: size },
  );
}
