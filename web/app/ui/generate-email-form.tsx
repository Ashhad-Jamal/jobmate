"use client";

import { useActionState } from "react";

import { generateApplicationEmail, type FormState } from "../actions";
import { FormMessage } from "./cv-upload-form";
import { SubmitButton } from "./submit-button";

export function GenerateEmailForm({ applicationId, regenerate }: { applicationId: number; regenerate: boolean }) {
  const [state, action] = useActionState<FormState>(generateApplicationEmail.bind(null, applicationId), {});

  return (
    <form action={action} className="flex flex-col gap-2">
      <SubmitButton
        pendingText="Writing your application... (10-20 seconds)"
        variant={regenerate ? "secondary" : "primary"}
      >
        {regenerate ? "Write a new version" : "Write my application email"}
      </SubmitButton>
      <FormMessage state={state} />
    </form>
  );
}
