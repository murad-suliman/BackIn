import { expect, it } from "vitest";
import { INK, accent, onColor } from "@/lib/color";

it("picks readable text for any shop colour", () => {
  for (const dark of ["#12265a", "#000000", "#b3261e", "#0a5c36"]) expect(onColor(dark), dark).toBe("#ffffff");
  for (const light of ["#ffffff", "#ffd25e", "#00ff00", "#c9cdd6"]) expect(onColor(light), light).toBe(INK);
});

it("K5: uses the shop colour for links and buttons only when it can be read on white", () => {
  for (const dark of ["#12265a", "#0a5c36", "#b3261e"]) expect(accent(dark), dark).toBe(dark);
  for (const light of ["#ffd25e", "#00ff00", "#8a919e"]) expect(accent(light), light).toBe(INK);
});
