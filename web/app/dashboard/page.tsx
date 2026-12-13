import Link from "next/link";
import { Suspense } from "react";

import { requireUser } from "@/lib/auth";

import { CvUploadForm } from "../ui/cv-upload-form";
import { PasteJobForm } from "../ui/paste-job-form";
import { ScoreBadge, STATUS_LABELS } from "../ui/score-badge";

export default function DashboardPage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-8">
      <Suspense fallback={<p className="text-sm text-zinc-500">Loading your dashboard...</p>}>
        <Dashboard />
      </Suspense>
    </main>
  );
}

async function Dashboard() {
  const { user, supabase } = await requireUser();
  const [{ data: profile }, { data: applications }] = await Promise.all([
    supabase.from("profiles").select("name, cv_file_name, cv_updated_at").eq("id", user.id).single(),
    supabase
      .from("applications")
      .select("id, job_title, company, city, score, status, created_at")
      .order("created_at", { ascending: false }),
  ]);
  const hasCv = Boolean(profile?.cv_file_name);
  const firstName = profile?.name?.split(" ")[0];

  return (
    <>
      <h1 className="text-2xl font-bold text-zinc-900">{firstName ? `Hi ${firstName}` : "Your dashboard"}</h1>

      <section className="rounded-2xl border border-zinc-200 bg-white p-5">
        <h2 className="font-semibold text-zinc-900">1. Your CV</h2>
        <p className="mt-1 mb-4 text-sm text-zinc-600">
          {hasCv
            ? `Using ${profile?.cv_file_name}, uploaded ${formatDate(profile?.cv_updated_at)}.`
            : "Upload your CV as a PDF. JobMate reads it to compare you with each job."}
        </p>
        <CvUploadForm hasCv={hasCv} />
      </section>

      <section className="rounded-2xl border border-zinc-200 bg-white p-5">
        <h2 className="font-semibold text-zinc-900">2. Paste a job</h2>
        <p className="mt-1 mb-4 text-sm text-zinc-600">Copy any job post and paste it here.</p>
        <PasteJobForm hasCv={hasCv} />
      </section>

      <section>
        <h2 className="mb-3 font-semibold text-zinc-900">Your applications ({applications?.length ?? 0})</h2>
        {applications?.length ? (
          <ul className="flex flex-col gap-2">
            {applications.map((app) => (
              <li key={app.id}>
                <Link
                  href={`/applications/${app.id}`}
                  className="flex items-center justify-between gap-3 rounded-xl border border-zinc-200 bg-white p-4 hover:border-emerald-300"
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium text-zinc-900">{app.job_title}</p>
                    <p className="truncate text-sm text-zinc-500">
                      {[app.company, app.city, formatDate(app.created_at)].filter(Boolean).join(" · ")}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <ScoreBadge score={app.score} />
                    <span className="text-xs text-zinc-500">{STATUS_LABELS[app.status] ?? app.status}</span>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="rounded-xl border border-dashed border-zinc-300 p-6 text-center text-sm text-zinc-500">
            Jobs you check will appear here, so you can track where you applied.
          </p>
        )}
      </section>
    </>
  );
}

function formatDate(value: string | null | undefined): string {
  if (!value) return "";
  return new Date(value).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Asia/Karachi" });
}
