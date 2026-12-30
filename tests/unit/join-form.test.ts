import { describe, expect, it } from "vitest";
import { readJoin, sendProblem } from "@/lib/join-form";
import { t } from "@/messages/en";

const e = t.errors;
const read = (name: string, contact: string) => readJoin({ name, contact, agreed: false });

describe("J4, J7: one field for a mobile or an email", () => {
  it("chooses the channel from what was typed", () => {
    expect(read("Sean Byrne", "085 000 0002")).toEqual({ ok: { name: "Sean Byrne", contact: "+353850000002" } });
    expect(read(" Sean  Byrne ", " Sean@Example.com ")).toEqual({ ok: { name: "Sean Byrne", contact: "sean@example.com" } });
    expect(read("مراد", "+353 85 000 0002")).toEqual({ ok: { name: "مراد", contact: "+353850000002" } });
  });

  it("says what is wrong with the number, the email or neither", () => {
    for (const mobile of ["123", "01 234 5678", "+353 85"]) expect(read("Sean", mobile), mobile).toEqual({ errors: { contact: e.mobile } });
    for (const email of ["sean@", "@x.com", "sean@example", "sean example@x.com"]) expect(read("Sean", email), email).toEqual({ errors: { contact: e.email } });
    for (const other of ["", "sean", "sean.example.com"]) expect(read("Sean", other), other).toEqual({ errors: { contact: e.contact } });
  });

  it("rejects a name without letters or with digits, and reports both fields together", () => {
    for (const name of ["", "12", "!", "S", "Sean 085", "x".repeat(81)]) expect(read(name, "0850000002"), name).toEqual({ errors: { name: e.fullName } });
    for (const name of ["Seán O’Brien-Walsh", "Li", "J. P. Ryan"]) expect(read(name, "0850000002").errors, name).toBeUndefined();
    expect(read("", "123")).toEqual({ errors: { name: e.fullName, contact: e.mobile } });
  });
});

it("J11: a code that cannot be sent names the number or the email", () => {
  expect(sendProblem("+353850000002", { status: 422 })).toBe(e.sendMobile);
  expect(sendProblem("a@example.com", { status: 400 })).toBe(e.sendEmail);
  expect(sendProblem("a@example.com", { status: 429 })).toBe(e.wait);
});
