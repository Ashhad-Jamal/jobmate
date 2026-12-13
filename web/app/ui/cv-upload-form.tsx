"use client";

import { useActionState } from "react";

import { uploadCv, type FormState } from "../actions";
import { SubmitButton } from "./submit-button";

export function CvUploadForm({ hasCv }: { hasCv: boolean }) {
  const [state, action] = useActionState<FormState, FormData>(uploadCv, {});

  return (
    <form action={action} className="flex flex-col gap-3">
      <input
        type="file"
        name="cv"
        accept="application/pdf,.pdf"
        required
        aria-label="CV file (PDF)"
        className="block w-full text-sm text-zinc-600 file:mr-3 file:rounded-lg file:border-0 file:bg-emerald-50 file:px-4 file:py-2 file:text-sm file:font-semibold file:text-emerald-800 hover:file:bg-emerald-100"
      />
      <SubmitButton pendingText="Reading your CV..." variant={hasCv ? "secondary" : "primary"}>
        {hasCv ? "Replace CV" : "Upload CV"}
      </SubmitButton>
      <FormMessage state={state} />
    </form>
  );
}

export function FormMessage({ state }: { state: FormState }) {
  if (state.error) {
    return (
      <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
        {state.error}
      </p>
    );
  }
  if (state.message) {
    return (
      <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
        {state.message}
      </p>
    );
  }
  return null;
}
