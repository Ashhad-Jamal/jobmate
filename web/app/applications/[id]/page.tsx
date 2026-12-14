import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { requireUser } from "@/lib/auth";

import { deleteApplication, updateStatus } from "../../actions";
import { DeleteButton } from "../../ui/delete-button";
import { CoverLetterEditor, EmailComposer } from "../../ui/email-composer";
import { GenerateCoverLetterForm, GenerateEmailForm } from "../../ui/generate-form";
import { ScoreBadge, STATUS_LABELS } from "../../ui/score-badge";
import { SubmitButton } from "../../ui/submit-button";

export default function ApplicationPage({ params }: PageProps<"/applications/[id]">) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-5 px-4 py-8">
      <Link href="/dashboard" className="text-sm text-zinc-500 hover:text-emerald-700">
        ← Back to dashboard
      </Link>
      <Suspense fallback={<p className="text-sm text-zinc-500">Loading...</p>}>
        <Application params={params} />
      </Suspense>
    </main>
  );
}

async function Application({ params }: Pick<PageProps<"/applications/[id]">, "params">) {
  const id = Number((await params).id);
  if (!Number.isSafeInteger(id)) notFound();

  const { supabase } = await requireUser();
  const { data: app } = await supabase.from("applications").select("*").eq("id", id).maybeSingle();
  if (!app) notFound(); // also covers other users' applications: Row Level Security hides them

  return (
    <>
      <section className="flex items-start justify-between gap-4 rounded-2xl border border-zinc-200 bg-white p-5">
        <div className="min-w-0">
          <h1 className="text-xl font-bold text-zinc-900">{app.job_title}</h1>
          <p className="mt-1 text-sm text-zinc-600">{[app.company, app.city].filter(Boolean).join(" · ")}</p>
          {app.job_url && (
            <a
              href={app.job_url}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-2 inline-block text-sm text-emerald-700 underline"
            >
              Open job post
            </a>
          )}
        </div>
        <ScoreBadge score={app.score} size="lg" />
      </section>

      <section className="rounded-2xl border border-zinc-200 bg-white p-5">
        <h2 className="font-semibold text-zinc-900">Why this score</h2>
        <p className="mt-2 text-sm text-zinc-700">{app.match_reason}</p>
        <SkillList title="You have" items={app.matching_skills} className="bg-emerald-50 text-emerald-800" />
        <SkillList title="Missing" items={app.missing_skills} className="bg-red-50 text-red-700" />
      </section>

      {app.cv_tips.length > 0 && (
        <section className="rounded-2xl border border-zinc-200 bg-white p-5">
          <h2 className="font-semibold text-zinc-900">Improve your CV for this job</h2>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-zinc-700">
            {app.cv_tips.map((tip: string) => (
              <li key={tip}>{tip}</li>
            ))}
          </ul>
        </section>
      )}

      <section className="flex flex-col gap-4 rounded-2xl border border-zinc-200 bg-white p-5">
        <h2 className="font-semibold text-zinc-900">Your application email</h2>
        {app.email_body && (
          <EmailComposer
            key={`${app.email_subject}\n${app.email_body}`}
            initialTo={app.apply_email ?? ""}
            initialSubject={app.email_subject ?? ""}
            initialBody={app.email_body}
          />
        )}
        <GenerateEmailForm applicationId={app.id} regenerate={Boolean(app.email_body)} />
      </section>

      <section className="flex flex-col gap-4 rounded-2xl border border-zinc-200 bg-white p-5">
        <div>
          <h2 className="font-semibold text-zinc-900">Your cover letter</h2>
          <p className="mt-1 text-sm text-zinc-600">A formal letter, for jobs that ask for one or to attach with your CV.</p>
        </div>
        {app.cover_letter && <CoverLetterEditor key={app.cover_letter} initialLetter={app.cover_letter} />}
        <GenerateCoverLetterForm applicationId={app.id} regenerate={Boolean(app.cover_letter)} />
      </section>

      <section className="flex flex-col gap-3 rounded-2xl border border-zinc-200 bg-white p-5">
        <h2 className="font-semibold text-zinc-900">Track this application</h2>
        <form action={updateStatus.bind(null, app.id)} className="flex flex-wrap items-center gap-2">
          <select
            name="status"
            defaultValue={app.status}
            aria-label="Application status"
            className="h-11 rounded-xl border border-zinc-300 bg-white px-3 text-base"
          >
            {Object.entries(STATUS_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          <SubmitButton pendingText="Saving..." variant="secondary">
            Save status
          </SubmitButton>
        </form>
        {app.follow_up_at && app.status === "applied" && (
          <p className="text-sm text-zinc-600">
            No reply yet? Follow up on{" "}
            <strong>
              {new Date(app.follow_up_at).toLocaleDateString("en-GB", {
                day: "numeric",
                month: "long",
                timeZone: "Asia/Karachi",
              })}
            </strong>
            .
          </p>
        )}
      </section>

      <details className="rounded-2xl border border-zinc-200 bg-white p-5">
        <summary className="cursor-pointer font-semibold text-zinc-900">Job post you pasted</summary>
        <p className="mt-3 text-sm whitespace-pre-wrap text-zinc-700">{app.job_text}</p>
      </details>

      <div>
        <DeleteButton action={deleteApplication.bind(null, app.id)} />
      </div>
    </>
  );
}

function SkillList({ title, items, className }: { title: string; items: string[]; className: string }) {
  if (!items.length) return null;
  return (
    <div className="mt-4">
      <h3 className="text-sm font-semibold text-zinc-800">{title}</h3>
      <ul className="mt-2 flex flex-wrap gap-2">
        {items.map((item) => (
          <li key={item} className={`rounded-full px-3 py-1 text-xs font-medium ${className}`}>
            {item}
          </li>
        ))}
      </ul>
    </div>
  );
}
