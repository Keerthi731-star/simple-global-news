import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Link from "next/link";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Simple Global Briefing",
  description:
    "Daily news briefings, GD points, and interview preparation for B.Tech students.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col bg-slate-950 text-slate-100">
        <div className="flex-1">{children}</div>
        <footer className="border-t border-slate-800 bg-slate-950 py-6 text-xs text-slate-400">
          <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-3 px-4">
            <span>© 2026 Simple Global Briefing</span>
            <div className="flex items-center gap-4">
              <Link href="/privacy" className="underline hover:text-slate-200">
                Privacy Policy
              </Link>
              <Link href="/terms" className="underline hover:text-slate-200">
                Terms of Service
              </Link>
            </div>
          </div>
        </footer>
      </body>
    </html>
  );
}