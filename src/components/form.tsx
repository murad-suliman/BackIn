"use client";
import { useId, type ComponentProps } from "react";
import { useFormStatus } from "react-dom";

export function Submit({ children, className = "btn", style }: Pick<ComponentProps<"button">, "children" | "className" | "style">) {
  const { pending } = useFormStatus();
  return (
    <button className={className} style={pending ? undefined : style} disabled={pending} aria-busy={pending}>
      {children}
    </button>
  );
}

type FieldProps = { label: string; note?: string; error?: string } & ComponentProps<"input">;

/** `error` replaces `note` under the input, and screen readers announce it with the field. */
export function Field({ label, note, error, ...input }: FieldProps) {
  const id = useId();
  const below = error ?? note;
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-[15px] font-semibold">
        {label}
      </label>
      <input
        required
        {...input}
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={below ? `${id}-below` : undefined}
        className="min-h-13 w-full rounded-xl border border-[#8a919e] bg-white px-3.5 text-[17px] read-only:bg-page aria-invalid:border-2 aria-invalid:border-danger"
      />
      {below && (
        <p id={`${id}-below`} role={error ? "alert" : undefined} className={`text-sm ${error ? "font-semibold text-danger" : "text-muted"}`}>
          {below}
        </p>
      )}
    </div>
  );
}

export const Problem = ({ children }: { children?: string }) => (
  <p role="alert" className={children ? "rounded-xl bg-[#f9d5d2] px-4 py-3 text-[15px] text-[#7e1610]" : "sr-only"}>
    {children}
  </p>
);
