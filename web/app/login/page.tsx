import type { Metadata } from "next";
import { Suspense } from "react";

import { AuthCard } from "../ui/auth-card";
import { LogInForm } from "../ui/auth-forms";

export const metadata: Metadata = { title: "Log in | JobMate" };

const NOTICES: Record<string, string> = {
  required: "Please log in to continue.",
  link: "That link has expired or was already used. Please log in, or ask for a new link.",
};

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <AuthCard title="Log in" intro="Welcome back to JobMate.">
      <Suspense fallback={null}>
        <Notice searchParams={searchParams} />
      </Suspense>
      <LogInForm />
    </AuthCard>
  );
}

async function Notice({ searchParams }: Pick<PageProps<"/login">, "searchParams">) {
  const { login } = await searchParams;
  const text = typeof login === "string" && Object.hasOwn(NOTICES, login) ? NOTICES[login] : null;
  if (!text) return null;
  return <p className="mb-4 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">{text}</p>;
}
