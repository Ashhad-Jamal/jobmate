"use client";

import Link from "next/link";
import { useActionState } from "react";

import { MAX_PASSWORD, MIN_PASSWORD } from "@/lib/auth-forms";

import {
  logIn,
  requestPasswordReset,
  signUp,
  updatePassword,
  type AuthFormState,
  type FormState,
} from "../actions";
import { FormMessage } from "./cv-upload-form";
import { SubmitButton } from "./submit-button";

const inputClass =
  "h-11 w-full rounded-xl border border-zinc-300 bg-white px-3 text-base outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100";
const labelClass = "flex flex-col gap-1 text-sm font-medium text-zinc-700";

function EmailField({ defaultValue }: { defaultValue?: string }) {
  return (
    <label className={labelClass}>
      Email
      <input
        type="email"
        name="email"
        required
        autoComplete="email"
        defaultValue={defaultValue}
        className={inputClass}
      />
    </label>
  );
}

function NewPasswordField({ name = "password", label = "Password" }: { name?: string; label?: string }) {
  return (
    <label className={labelClass}>
      {label}
      <input
        type="password"
        name={name}
        required
        minLength={MIN_PASSWORD}
        maxLength={MAX_PASSWORD}
        autoComplete="new-password"
        className={inputClass}
      />
    </label>
  );
}

const passwordHint = (
  <p className="-mt-2 text-xs text-zinc-500">At least {MIN_PASSWORD} characters, with a letter and a number.</p>
);

export function SignUpForm() {
  const [state, action] = useActionState<AuthFormState, FormData>(signUp, {});
  if (state.message) return <FormMessage state={state} />;

  return (
    <form action={action} className="flex flex-col gap-4">
      <label className={labelClass}>
        Your name
        <input name="name" autoComplete="name" maxLength={100} className={inputClass} />
      </label>
      <EmailField defaultValue={state.email} />
      <NewPasswordField />
      {passwordHint}
      <SubmitButton pendingText="Creating your account...">Create account</SubmitButton>
      <FormMessage state={state} />
      <p className="text-center text-sm text-zinc-600">
        Already have an account?{" "}
        <Link href="/login" className="font-semibold text-emerald-700 hover:underline">
          Log in
        </Link>
      </p>
    </form>
  );
}

export function LogInForm() {
  const [state, action] = useActionState<AuthFormState, FormData>(logIn, {});

  return (
    <form action={action} className="flex flex-col gap-4">
      <EmailField defaultValue={state.email} />
      <label className={labelClass}>
        <span className="flex items-center justify-between">
          Password
          <Link href="/forgot-password" className="text-xs font-normal text-emerald-700 hover:underline">
            Forgot password?
          </Link>
        </span>
        <input type="password" name="password" required autoComplete="current-password" className={inputClass} />
      </label>
      <SubmitButton pendingText="Logging in...">Log in</SubmitButton>
      <FormMessage state={state} />
      <p className="text-center text-sm text-zinc-600">
        New to JobMate?{" "}
        <Link href="/signup" className="font-semibold text-emerald-700 hover:underline">
          Create a free account
        </Link>
      </p>
    </form>
  );
}

export function ForgotPasswordForm() {
  const [state, action] = useActionState<AuthFormState, FormData>(requestPasswordReset, {});
  if (state.message) return <FormMessage state={state} />;

  return (
    <form action={action} className="flex flex-col gap-4">
      <EmailField defaultValue={state.email} />
      <SubmitButton pendingText="Sending...">Send me a reset link</SubmitButton>
      <FormMessage state={state} />
      <Link href="/login" className="text-center text-sm text-emerald-700 hover:underline">
        Back to log in
      </Link>
    </form>
  );
}

export function ResetPasswordForm() {
  const [state, action] = useActionState<FormState, FormData>(updatePassword, {});

  return (
    <form action={action} className="flex flex-col gap-4">
      <NewPasswordField label="New password" />
      {passwordHint}
      <NewPasswordField name="confirm" label="Type it again" />
      <SubmitButton pendingText="Saving...">Save new password</SubmitButton>
      <FormMessage state={state} />
    </form>
  );
}
