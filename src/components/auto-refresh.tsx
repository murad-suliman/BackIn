"use client";
import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Shows a new stamp while the customer stands at the till: every 4 seconds for 3 minutes, and on coming back to the page. */
export function AutoRefresh() {
  const router = useRouter();
  useEffect(() => {
    let until = Date.now() + 180_000;
    const timer = setInterval(() => document.visibilityState === "visible" && Date.now() < until && router.refresh(), 4000);
    const back = () => {
      if (document.visibilityState !== "visible") return;
      until = Date.now() + 180_000;
      router.refresh();
    };
    document.addEventListener("visibilitychange", back);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", back);
    };
  }, [router]);
  return null;
}
