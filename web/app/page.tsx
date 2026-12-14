import Link from "next/link";
import { Suspense } from "react";

import { getCurrentUser } from "@/lib/auth";


const STEPS = [
  { title: "Upload your CV", text: "Once. A PDF from Word or Google Docs." },
  {
    title: "Paste any job",
    text: "From Rozee, LinkedIn, Facebook, WhatsApp or a newspaper ad. Text or link.",
  },
  {
    title: "See your match",
    text: "A match score, the skills you're missing, and tips to improve your CV for this job.",
  },
  {
    title: "Apply in one click",
    text: "A tailored application email, opened in Gmail with the address, subject and letter filled in.",
  },
];

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col px-4 py-12 sm:py-16">
      <section className="text-center">
        <h1 className="text-3xl font-bold tracking-tight text-zinc-900 sm:text-5xl">
          Paste a job. Get a tailored application.
        </h1>
        <p className="mx-auto mt-4 max-w-xl text-base text-zinc-600 sm:text-lg">
          Stop sending the same CV everywhere. JobMate shows how well you match any job, what you&apos;re
          missing, and writes an application email for it.
        </p>
        <div className="mt-8 flex flex-col items-center gap-3">
          <Suspense fallback={<SignUpButtons />}>
            <CallToAction />
          </Suspense>
          <p className="text-xs text-zinc-500">Free. Your CV is private to you.</p>
        </div>
      </section>

      <ol className="mt-14 grid gap-4 sm:grid-cols-2">
        {STEPS.map((step, i) => (
          <li key={step.title} className="rounded-2xl border border-zinc-200 bg-white p-5">
            <span className="text-sm font-bold text-emerald-700">Step {i + 1}</span>
            <h2 className="mt-1 font-semibold text-zinc-900">{step.title}</h2>
            <p className="mt-1 text-sm text-zinc-600">{step.text}</p>
          </li>
        ))}
      </ol>
    </main>
  );
}

async function CallToAction() {
  const user = await getCurrentUser();
  if (!user) return <SignUpButtons />;
  return (
    <Link
      href="/dashboard"
      className="flex h-12 items-center rounded-xl bg-emerald-700 px-6 font-semibold text-white hover:bg-emerald-800"
    >
      Open my dashboard
    </Link>
  );
}

function SignUpButtons() {
  return (
    <div className="flex flex-col gap-3 sm:flex-row">
      <Link
        href="/signup"
        className="flex h-12 items-center justify-center rounded-xl bg-emerald-700 px-6 font-semibold text-white hover:bg-emerald-800"
      >
        Create free account
      </Link>
      <Link
        href="/login"
        className="flex h-12 items-center justify-center rounded-xl border border-zinc-300 bg-white px-6 font-semibold text-zinc-800 hover:bg-zinc-50"
      >
        Log in
      </Link>
    </div>
  );
}
