import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Basil & Brass — Headcount",
  description: "Upload a guest list, get a reliable headcount and dietary summary back.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <header className="top">
          <a href="/" className="brand">
            <span className="mark" aria-hidden>
              B&amp;B
            </span>
            Basil &amp; Brass <span className="muted">Headcount</span>
          </a>
        </header>
        <main className="wrap">{children}</main>
      </body>
    </html>
  );
}
