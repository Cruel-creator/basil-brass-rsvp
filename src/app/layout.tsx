import type { Metadata, Viewport } from "next";
import { Fraunces, Geist, Geist_Mono } from "next/font/google";
import Link from "next/link";
import { Mark } from "@/components/Mark";
import { MotionProvider } from "@/components/MotionProvider";
import "./globals.css";

const sans = Geist({ subsets: ["latin"], variable: "--font-geist-sans", display: "swap" });
const mono = Geist_Mono({ subsets: ["latin"], variable: "--font-geist-mono", display: "swap" });
const display = Fraunces({ subsets: ["latin"], variable: "--font-fraunces", display: "swap", style: ["normal", "italic"], axes: ["opsz", "SOFT"] });

export const metadata: Metadata = {
  title: { default: "Basil & Brass · RSVP headcount for client events", template: "%s · Basil & Brass" },
  description: "Upload a guest list. Get a headcount you can trust, with a dietary summary, without chasing a single guest.",
};

export const viewport: Viewport = { themeColor: "#f6f7f4" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable} ${display.variable}`}>
      <body className="min-h-dvh">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-3 focus:z-50 focus:rounded-md focus:bg-surface focus:px-3 focus:py-2"
        >
          Skip to content
        </a>
        <header className="sticky top-0 z-30 border-b border-hairline bg-canvas/80 backdrop-blur-md backdrop-saturate-150">
          <div className="mx-auto flex h-14 max-w-[1200px] items-center justify-between px-4 sm:px-6">
            <Link href="/" className="flex items-center gap-2.5 rounded-md text-[15px] font-semibold tracking-[-0.01em] text-ink no-underline">
              <Mark />
              Basil &amp; Brass
              <span className="hidden font-normal text-ink-subtle sm:inline">Headcount</span>
            </Link>
            <Link href="/" className="btn btn-quiet min-h-9 px-3 text-[13px]">
              New event
            </Link>
          </div>
        </header>
        <main id="main" className="mx-auto max-w-[1200px] px-4 pb-24 pt-8 sm:px-6 sm:pt-12">
          <MotionProvider>{children}</MotionProvider>
        </main>
      </body>
    </html>
  );
}
