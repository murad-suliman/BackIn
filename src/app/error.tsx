"use client";
import { t } from "@/messages/en";

export default function Failed() {
  return (
    <div className="flex grow flex-col gap-4 bg-white p-5 pt-12">
      <h1 className="text-2xl font-bold">{t.failed.title}</h1>
      <button className="btn" onClick={() => location.reload()}>
        {t.failed.retry}
      </button>
    </div>
  );
}
