import { expect, it } from "vitest";
import { INK, onColor } from "@/lib/color";

it("picks readable text for any shop colour", () => {
  for (const dark of ["#12265a", "#000000", "#b3261e", "#0a5c36"]) expect(onColor(dark), dark).toBe("#ffffff");
  for (const light of ["#ffffff", "#ffd25e", "#00ff00", "#c9cdd6"]) expect(onColor(light), light).toBe(INK);
});
