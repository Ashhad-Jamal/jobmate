import type { Metadata } from "next";

import { AuthCard } from "../ui/auth-card";
import { ResetPasswordForm } from "../ui/auth-forms";

export const metadata: Metadata = { title: "Set a new password | JobMate" };

// Reached from the reset link in the email, which logs the user in first.
// Logged-out visitors are sent to /login by the proxy.
export default function ResetPasswordPage() {
  return (
    <AuthCard title="Set a new password">
      <ResetPasswordForm />
    </AuthCard>
  );
}
