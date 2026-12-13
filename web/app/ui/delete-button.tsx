"use client";

import { useState } from "react";

import { SubmitButton } from "./submit-button";

/** Two-step delete so one accidental tap doesn't remove an application. */
export function DeleteButton({ action }: { action: () => Promise<void> }) {
  const [confirming, setConfirming] = useState(false);

  if (!confirming) {
    return (
      <button
        type="button"
        onClick={() => setConfirming(true)}
        className="h-11 rounded-xl border border-red-200 bg-white px-5 text-sm font-semibold text-red-700 hover:bg-red-50"
      >
        Delete
      </button>
    );
  }
  return (
    <form action={action} className="flex items-center gap-2">
      <SubmitButton pendingText="Deleting..." variant="danger">
        Yes, delete
      </SubmitButton>
      <button type="button" onClick={() => setConfirming(false)} className="h-11 px-3 text-sm text-zinc-600">
        Cancel
      </button>
    </form>
  );
}
