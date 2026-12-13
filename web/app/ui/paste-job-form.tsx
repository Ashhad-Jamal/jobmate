"use client";

import { useActionState } from "react";

import { analyzeJobPost, type FormState } from "../actions";
import { FormMessage } from "./cv-upload-form";
import { SubmitButton } from "./submit-button";

export function PasteJobForm({ hasCv }: { hasCv: boolean }) {
  const [state, action] = useActionState<FormState, FormData>(analyzeJobPost, {});

  return (
    <form action={action} className="flex flex-col gap-3">
      <textarea
        name="job_text"
        rows={8}
        maxLength={15000}
        placeholder="Paste the full job post here: from Rozee, LinkedIn, Facebook, WhatsApp, a newspaper ad..."
        aria-label="Job post text"
        className="w-full rounded-xl border border-zinc-300 bg-white p-3 text-base outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100"
      />
      <div className="flex items-center gap-3 text-xs text-zinc-500">
        <span className="h-px flex-1 bg-zinc-200" />
        or paste a link
        <span className="h-px flex-1 bg-zinc-200" />
      </div>
      <input
        type="url"
        name="job_url"
        inputMode="url"
        placeholder="https://company.com/careers/job-123"
        aria-label="Job post link"
        className="h-11 w-full rounded-xl border border-zinc-300 bg-white px-3 text-base outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100"
      />
      <p className="text-xs text-zinc-500">
        Links from LinkedIn and some other sites can&apos;t be read. If a link fails, paste the text instead.
      </p>
      <SubmitButton pendingText="Checking your match... (10-20 seconds)" disabled={!hasCv}>
        Check my match
      </SubmitButton>
      {!hasCv && <p className="text-sm text-zinc-500">Upload your CV first to check your match.</p>}
      <FormMessage state={state} />
    </form>
  );
}
