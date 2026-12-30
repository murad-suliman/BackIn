import { expect, it } from "vitest";
import { amount, money, readCents } from "@/lib/money";

it("reads and shows amounts", () => {
  for (const [typed, cents] of [["22", 2200], ["22.5", 2250], ["22,50", 2250], ["€ 7", 700], ["0.01", 1], ["1000", 100000]] as const) expect(readCents(typed), typed).toBe(cents);
  for (const typed of ["", "0", "-5", "1000.01", "22.505", "abc", "1e3", "2 2"]) expect(readCents(typed), typed).toBeUndefined();
  expect([money(2200), money(2250), amount(2200), amount(2250)]).toEqual(["€22", "€22.50", "22", "22.50"]);
});
