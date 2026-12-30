import { brand } from "@/lib/color";
import { initials } from "./ui";

/** The shop's logo, or its initials. `logo` is the picture's ID, or a picture the owner has just chosen. */
export function Logo({ name, color, logo }: { name: string; color: string; logo?: string | null }) {
  const { background, color: text } = brand(color);
  if (logo) {
    return <img src={logo.startsWith("data:") ? logo : `/logo/${logo}`} alt="" width={42} height={42} className="size-10.5 shrink-0 rounded-xl bg-white object-contain" />;
  }
  return (
    <span aria-hidden="true" className="grid size-10.5 shrink-0 place-items-center rounded-xl font-head font-bold" style={{ background: text, color: background }}>
      {initials(name)}
    </span>
  );
}
