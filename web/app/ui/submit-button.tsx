"use client";

import { useFormStatus } from "react-dom";

const STYLES = {
  primary: "bg-emerald-700 text-white hover:bg-emerald-800 disabled:bg-emerald-700/60",
  secondary: "border border-zinc-300 bg-white text-zinc-800 hover:bg-zinc-50 disabled:text-zinc-400",
  danger: "border border-red-200 bg-white text-red-700 hover:bg-red-50 disabled:text-red-300",
};

/** A submit button that shows a "working" label while its form is being processed. */
export function SubmitButton({
  children,
  pendingText,
  variant = "primary",
  disabled = false,
  className = "",
}: {
  children: React.ReactNode;
  pendingText: string;
  variant?: keyof typeof STYLES;
  disabled?: boolean;
  className?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending || disabled}
      aria-busy={pending}
      className={`h-11 rounded-xl px-5 text-sm font-semibold transition-colors disabled:cursor-not-allowed ${STYLES[variant]} ${className}`}
    >
      {pending ? pendingText : children}
    </button>
  );
}
