import Link from "next/link";
import { t } from "@/messages/en";
import { signOut } from "@/app/actions";

export function TopBar({ title, back, note }: { title: string; back?: string; note?: string }) {
  return (
    <header className="flex min-h-16 items-center gap-2 border-b border-line bg-white px-3 py-2.5">
      {back && (
        <Link href={back} aria-label={t.back} className="grid size-11 place-items-center">
          <svg className="rtl:-scale-x-100" viewBox="0 0 24 24" width="24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M15 5l-7 7 7 7" />
          </svg>
        </Link>
      )}
      <h1 className="grow ps-2 text-lg font-bold break-words">{title}</h1>
      {note && <p className="shrink-0 pe-2 text-sm text-muted">{note}</p>}
    </header>
  );
}

export const Screen = ({ children, plain }: { children: React.ReactNode; plain?: boolean }) => (
  <div className={`flex grow flex-col gap-4 p-5 ${plain ? "bg-white pt-12" : ""}`}>{children}</div>
);

export const SignOut = () => (
  <form action={signOut} className="text-center">
    <button className="btn-link">{t.signOut}</button>
  </form>
);

export const initials = (name: string) =>
  name.split(/\s+/).slice(0, 2).map((w) => Array.from(w)[0] ?? "").join("").toUpperCase();
