"use client";
import type { ComponentProps } from "react";
import { useFormStatus } from "react-dom";

export function Submit({ children, className = "btn", style }: Pick<ComponentProps<"button">, "children" | "className" | "style">) {
  const { pending } = useFormStatus();
  return (
    <button className={className} style={pending ? undefined : style} disabled={pending} aria-busy={pending}>
      {children}
    </button>
  );
}

export function Field({ label, ...input }: { label: string } & ComponentProps<"input">) {
  return (
    <label className="flex flex-col gap-1.5 text-[15px] font-semibold">
      {label}
      <input
        required
        {...input}
        className="min-h-13 w-full rounded-xl border border-[#8a919e] bg-white px-3.5 text-[17px] font-normal read-only:bg-page"
      />
    </label>
  );
}

export const Problem = ({ children }: { children?: string }) => (
  <p role="alert" className={children ? "rounded-xl bg-[#f9d5d2] px-4 py-3 text-[15px] text-[#7e1610]" : "sr-only"}>
    {children}
  </p>
);
