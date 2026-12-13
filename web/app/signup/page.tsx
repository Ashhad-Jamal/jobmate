import type { Metadata } from "next";

import { AuthCard } from "../ui/auth-card";
import { SignUpForm } from "../ui/auth-forms";

export const metadata: Metadata = { title: "Create account | JobMate" };

export default function SignUpPage() {
  return (
    <AuthCard title="Create your free account" intro="Your CV and applications are private to you.">
      <SignUpForm />
    </AuthCard>
  );
}
