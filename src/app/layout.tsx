import type { Metadata, Viewport } from "next";
import { Alexandria, IBM_Plex_Sans } from "next/font/google";
import { t } from "@/messages/en";
import "./globals.css";

// Downloaded at build time and served by us, so visitors' browsers never contact Google.
const plex = IBM_Plex_Sans({ subsets: ["latin", "latin-ext"], weight: ["400", "600", "700"], variable: "--font-plex" });
const alexandria = Alexandria({ subsets: ["latin", "latin-ext"], variable: "--font-alexandria" });

export const metadata: Metadata = { title: t.app, description: t.tagline, robots: { index: false } };
export const viewport: Viewport = { themeColor: "#12265a" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" dir="ltr" className={`${plex.variable} ${alexandria.variable}`}>
      <body>
        <main className="mx-auto flex min-h-dvh w-full max-w-120 flex-col">{children}</main>
      </body>
    </html>
  );
}
