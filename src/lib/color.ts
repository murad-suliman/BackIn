const channel = (hex: string, at: number) => {
  const c = parseInt(hex.slice(at, at + 2), 16) / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
const luminance = (hex: string) => 0.2126 * channel(hex, 1) + 0.7152 * channel(hex, 3) + 0.0722 * channel(hex, 5);

export const INK = "#14161b";

/** White or dark text, whichever has more contrast (WCAG) on the shop's own colour. */
export function onColor(background: string) {
  const l = luminance(background);
  return 1.05 / (l + 0.05) >= (l + 0.05) / (luminance(INK) + 0.05) ? "#ffffff" : INK;
}

export const brand = (color: string) => ({ background: color, color: onColor(color) });

/** Links, buttons and tick boxes on a customer page: the shop's colour, or ink when it is too light to read on white. */
export const accent = (color: string) => (1.05 / (luminance(color) + 0.05) >= 4.5 ? color : INK);
