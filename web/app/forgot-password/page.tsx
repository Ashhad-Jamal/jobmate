import type { Metadata } from "next";

import { AuthCard } from "../ui/auth-card";
import { ForgotPasswordForm } from "../ui/auth-forms";

export const metadata: Metadata = { title: "Forgot password | JobMate" };

export default function ForgotPasswordPage() {
  return (
    <AuthCard title="Forgot your password?" intro="Enter your email and we'll send you a link to set a new one.">
      <ForgotPasswordForm />
    </AuthCard>
  );
}
