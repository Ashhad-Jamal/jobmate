import type { Metadata } from "next";
import { Geist } from "next/font/google";
import Link from "next/link";
import { Suspense } from "react";

import { getCurrentUser } from "@/lib/auth";

import { signOut } from "./actions";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "JobMate: paste a job, get a tailored application",
  description:
    "Paste any job post. JobMate checks how well your CV matches, shows missing skills, and writes a tailored application email you can send from Gmail.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geistSans.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        <header className="border-b border-zinc-200 bg-white">
          <div className="mx-auto flex h-14 w-full max-w-3xl items-center justify-between px-4">
            <Link href="/" className="text-lg font-bold tracking-tight text-emerald-700">
              JobMate
            </Link>
            <Suspense fallback={null}>
              <AccountMenu />
            </Suspense>
          </div>
        </header>
        {children}
      </body>
    </html>
  );
}

async function AccountMenu() {
  const user = await getCurrentUser();
  if (!user) {
    return (
      <Link href="/login" className="text-sm font-medium text-zinc-700 hover:text-emerald-700">
        Log in
      </Link>
    );
  }
  return (
    <nav className="flex items-center gap-4 text-sm">
      <Link href="/dashboard" className="font-medium text-zinc-700 hover:text-emerald-700">
        Dashboard
      </Link>
      <form action={signOut}>
        <button type="submit" className="text-zinc-500 hover:text-zinc-800">
          Sign out
        </button>
      </form>
    </nav>
  );
}
