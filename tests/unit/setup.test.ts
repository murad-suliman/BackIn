import { describe, expect, it } from "vitest";
import { FIRST_REMINDERS, STEPS, dayLimits, lastStep, nextStep, readLogo, rewardCost, rewardOptions, stepNumber } from "@/lib/setup";

const services = [{ name: "Haircut", price_cents: 2200 }, { name: "Beard trim", price_cents: 1500 }, { name: "VIP cut", price_cents: 4000 }];

describe("setup", () => {
  it("W1: seven pages are steps 2 to 8", () => {
    expect(STEPS.map(stepNumber)).toEqual([2, 3, 4, 5, 6, 7, 8]);
    expect(nextStep("details")).toBe("services");
    expect(lastStep("services")).toBe("details");
    expect(lastStep("details")).toBeUndefined();
  });

  it("G1: rewards are the shop's own services", () => {
    expect(rewardOptions(services).map((o) => o.name)).toEqual(["Free haircut", "Free beard trim", "Free VIP cut", "50% off a haircut"]);
    expect(rewardOptions([])).toEqual([]);
    expect(rewardOptions([{ name: "x".repeat(80), price_cents: 100 }])).toEqual([]);
  });

  it("G1: says what a reward costs", () => {
    expect(rewardCost(services, 5, "Free haircut")).toBe("A gift worth €22 after €110 of paid visits, about 17% off.");
    expect(rewardCost(services, 5, "Free beard trim")).toContain("about 12% off");
    expect(rewardCost(services, 10, "50% off a haircut")).toContain("worth €11 after €220");
    expect(rewardCost(services, 5, "Something old")).toBeUndefined();
  });

  it("M1: the two messages stay a week apart", () => {
    expect(dayLimits(FIRST_REMINDERS)).toEqual({ first: [14, 38], second: [37, 59] });
  });

  it("L3: takes a JPEG only, up to 300 KB", () => {
    const file = (start: number[], size: number) => Buffer.concat([Buffer.from(start), Buffer.alloc(size)]).toString("base64");
    expect(readLogo(file([0xff, 0xd8, 0xff], 100))).toBeDefined();
    expect(readLogo(file([0xff, 0xd8, 0xff], 300_000))).toBeUndefined();
    expect(readLogo(Buffer.from("<svg onload=alert(1)>").toString("base64"))).toBeUndefined();
    expect(readLogo("")).toBeUndefined();
  });
});
