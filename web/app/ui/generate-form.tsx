"use client";

import { useActionState } from "react";

import { generateApplicationEmail, generateCoverLetter, type FormState } from "../actions";
import { FormMessage } from "./cv-upload-form";
import { SubmitButton } from "./submit-button";

function GenerateForm({
  action,
  regenerate,
  label,
  pendingText,
}: {
  action: () => Promise<FormState>;
  regenerate: boolean;
  label: string;
  pendingText: string;
}) {
  const [state, formAction] = useActionState<FormState>(action, {});
  return (
    <form action={formAction} className="flex flex-col gap-2">
      <SubmitButton pendingText={pendingText} variant={regenerate ? "secondary" : "primary"}>
        {regenerate ? "Write a new version" : label}
      </SubmitButton>
      <FormMessage state={state} />
    </form>
  );
}

export function GenerateEmailForm({ applicationId, regenerate }: { applicationId: number; regenerate: boolean }) {
  return (
    <GenerateForm
      action={generateApplicationEmail.bind(null, applicationId)}
      regenerate={regenerate}
      label="Write my application email"
      pendingText="Writing your email... (10-20 seconds)"
    />
  );
}

export function GenerateCoverLetterForm({ applicationId, regenerate }: { applicationId: number; regenerate: boolean }) {
  return (
    <GenerateForm
      action={generateCoverLetter.bind(null, applicationId)}
      regenerate={regenerate}
      label="Write my cover letter"
      pendingText="Writing your cover letter... (10-20 seconds)"
    />
  );
}
