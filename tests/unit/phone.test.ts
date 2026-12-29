import { expect, it } from "vitest";
import { parsePhone } from "@/lib/phone";

it("reads Irish mobiles however people type them", () => {
  for (const text of ["085 123 4567", "0851234567", "+353 85 123 4567", "00353851234567", "(085) 123-4567"]) {
    expect(parsePhone(text, { mobile: true }), text).toBe("+353851234567");
  }
});

it("rejects landlines where a code must arrive, and rubbish everywhere", () => {
  expect(parsePhone("01 234 5678")).toBe("+35312345678");
  expect(parsePhone("01 234 5678", { mobile: true })).toBeNull();
  for (const text of ["", "12", "hello", "085123"]) expect(parsePhone(text)).toBeNull();
});
