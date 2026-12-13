"use server";

import { refresh } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { AiError, getAiProvider } from "@/lib/ai";
import { analyzeJob, writeApplicationEmail } from "@/lib/ai/job-ai";
import { requireUser } from "@/lib/auth";
import { authErrorMessage, checkEmail, checkNewPassword, normalizeEmail } from "@/lib/auth-forms";
import {
  buildMimeMessage,
  getAccessToken,
  GmailError,
  googleOAuthConfig,
  revokeToken,
  sendGmail,
  validateDraft,
} from "@/lib/gmail-send";
import { cleanText, MIN_JOB_TEXT } from "@/lib/job-text";
import { CvError, extractCvText, MAX_CV_BYTES } from "@/lib/pdf";
import { fetchJobText, JobLinkError } from "@/lib/safe-fetch";
import { createClient } from "@/lib/supabase/server";
import { decryptSecret } from "@/lib/token-crypto";

export type FormState = { error?: string; message?: string };

type Supabase = Awaited<ReturnType<typeof createClient>>;

const STATUSES = ["saved", "applied", "interview", "rejected", "offer"] as const;
const FOLLOW_UP_DAYS = 7;

/** Errors we created on purpose carry a message that's safe to show the user. */
function userMessage(error: unknown): string {
  if (error instanceof AiError ||
    error instanceof CvError ||
    error instanceof JobLinkError ||
    error instanceof GmailError) {
    return error.message;
  }
  console.error(error);
  return "Something went wrong. Please try again.";
}

/** Count one AI request against the user's daily limit (see consume_ai_credit in schema.sql). */
async function consumeAiCredit(supabase: Supabase): Promise<void> {
  const { data, error } = await supabase.rpc("consume_ai_credit");
  if (error) throw error;
  if (data !== true) {
    throw new AiError("You've used today's AI requests. Please come back tomorrow.");
  }
}

async function getCvText(supabase: Supabase, userId: string): Promise<string> {
  const { data } = await supabase.from("profiles").select("cv_text").eq("id", userId).single();
  if (!data?.cv_text) throw new CvError("Please upload your CV first.");
  return data.cv_text;
}

// ---------- Login (email + password) ----------

export type AuthFormState = FormState & { email?: string };

async function siteOrigin(): Promise<string> {
  const requestHeaders = await headers();
  return (
    requestHeaders.get("origin") ?? `https://${requestHeaders.get("x-forwarded-host") ?? requestHeaders.get("host")}`
  );
}

export async function signUp(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const name = String(formData.get("name") ?? "").trim().slice(0, 100);
  const email = normalizeEmail(formData.get("email"));
  const password = String(formData.get("password") ?? "");

  const problem = checkEmail(email) ?? checkNewPassword(password);
  if (problem) return { error: problem, email };

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: { full_name: name || null }, // the handle_new_user trigger copies this into profiles.name
      emailRedirectTo: `${await siteOrigin()}/auth/callback`,
    },
  });
  if (error) return { error: authErrorMessage(error.code), email };

  // With "Confirm email" turned off in Supabase, the user is logged in straight away.
  if (data.session) redirect("/dashboard");
  return { message: `Almost done! We sent a confirmation link to ${email}. Open it to activate your account.` };
}

export async function logIn(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const email = normalizeEmail(formData.get("email"));
  const password = String(formData.get("password") ?? "");
  if (checkEmail(email) || !password) return { error: "Please enter your email and password.", email };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) return { error: authErrorMessage(error.code), email };
  redirect("/dashboard");
}

export async function requestPasswordReset(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const email = normalizeEmail(formData.get("email"));
  const problem = checkEmail(email);
  if (problem) return { error: problem, email };

  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${await siteOrigin()}/auth/callback?next=/reset-password`,
  });
  if (error?.code === "over_email_send_rate_limit" || error?.code === "over_request_rate_limit") {
    return { error: authErrorMessage(error.code), email };
  }
  if (error) console.error("Password reset email failed", error.code);
  // Same answer whether or not the account exists, so nobody can test which emails are registered.
  return { message: `If ${email} has a JobMate account, we sent it a link to set a new password.` };
}

export async function updatePassword(_prev: FormState, formData: FormData): Promise<FormState> {
  const { supabase } = await requireUser();
  const password = String(formData.get("password") ?? "");
  const problem = checkNewPassword(password, String(formData.get("confirm") ?? ""));
  if (problem) return { error: problem };

  const { error } = await supabase.auth.updateUser({ password });
  if (error) return { error: authErrorMessage(error.code) };
  redirect("/dashboard");
}

export async function signOut(): Promise<void> {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/");
}

// ---------- CV ----------

export async function uploadCv(_prev: FormState, formData: FormData): Promise<FormState> {
  const { user, supabase } = await requireUser();
  const file = formData.get("cv");
  if (!(file instanceof File) || file.size === 0) return { error: "Please choose your CV (PDF)." };
  if (file.size > MAX_CV_BYTES) return { error: "Your CV is larger than 4 MB. Please upload a smaller PDF." };

  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const cvText = await extractCvText(bytes);

    const path = `${user.id}/cv.pdf`;
    const upload = await supabase.storage
      .from("cvs")
      .upload(path, bytes, { contentType: "application/pdf", upsert: true });
    if (upload.error) throw upload.error;

    const { error } = await supabase
      .from("profiles")
      .update({
        cv_path: path,
        cv_file_name: file.name.slice(0, 200),
        cv_text: cvText,
        cv_updated_at: new Date().toISOString(),
      })
      .eq("id", user.id);
    if (error) throw error;
  } catch (error) {
    return { error: userMessage(error) };
  }

  refresh();
  return { message: "CV saved. Now paste a job below." };
}

// ---------- Paste a job -> AI match ----------

export async function analyzeJobPost(_prev: FormState, formData: FormData): Promise<FormState> {
  const { user, supabase } = await requireUser();
  const pastedText = String(formData.get("job_text") ?? "");
  const jobUrl = String(formData.get("job_url") ?? "").trim() || null;

  let applicationId: number;
  try {
    const cvText = await getCvText(supabase, user.id);

    let jobText = cleanText(pastedText);
    if (!jobText && jobUrl) {
      jobText = cleanText((await fetchJobText(jobUrl)).text);
      if (jobText.length < MIN_JOB_TEXT) {
        throw new JobLinkError("We couldn't read the job from this link. Please copy and paste the job text instead.");
      }
    }
    if (jobText.length < MIN_JOB_TEXT) {
      return { error: "Please paste the full job post (at least a few lines), or a link to it." };
    }

    await consumeAiCredit(supabase);
    const analysis = await analyzeJob(getAiProvider(), { cvText, jobText });

    const { data, error } = await supabase
      .from("applications")
      .insert({
        user_id: user.id,
        job_text: jobText,
        job_url: jobUrl,
        job_title: analysis.job_title,
        company: analysis.company,
        city: analysis.city,
        apply_email: analysis.apply_email,
        score: analysis.score,
        matching_skills: analysis.matching_skills,
        missing_skills: analysis.missing_skills,
        match_reason: analysis.reason,
        cv_tips: analysis.cv_tips,
      })
      .select("id")
      .single();
    if (error) throw error;
    applicationId = data.id;
  } catch (error) {
    return { error: userMessage(error) };
  }

  redirect(`/applications/${applicationId}`);
}

// ---------- Tailored application email ----------

export async function generateApplicationEmail(applicationId: number): Promise<FormState> {
  const { user, supabase } = await requireUser();

  try {
    const { data: application } = await supabase
      .from("applications")
      .select("job_text, job_title, company")
      .eq("id", applicationId)
      .single();
    if (!application) return { error: "Application not found." };

    const cvText = await getCvText(supabase, user.id);
    await consumeAiCredit(supabase);
    const email = await writeApplicationEmail(getAiProvider(), {
      cvText,
      jobText: application.job_text,
      jobTitle: application.job_title,
      company: application.company,
    });

    const { error } = await supabase
      .from("applications")
      .update({ email_subject: email.subject, cover_letter: email.body })
      .eq("id", applicationId);
    if (error) throw error;
  } catch (error) {
    return { error: userMessage(error) };
  }

  refresh();
  return {};
}

// ---------- Send with Gmail (CV attached) ----------

/** The user's Google refresh token, decrypted. Null if Gmail isn't connected. */
async function getGmailRefreshToken(supabase: Supabase, userId: string): Promise<string | null> {
  const { data } = await supabase
    .from("gmail_connections")
    .select("refresh_token_enc")
    .eq("user_id", userId)
    .maybeSingle();
  if (!data) return null;
  try {
    return decryptSecret(data.refresh_token_enc, userId);
  } catch {
    // e.g. GMAIL_TOKEN_KEY was changed: the stored token can't be used any more.
    throw new GmailError("Your Gmail connection has expired. Please connect Gmail again.", "reconnect");
  }
}

export async function sendApplicationEmail(
  applicationId: number,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const { user, supabase } = await requireUser();
  let sentTo: string;

  try {
    const draft = validateDraft({
      to: String(formData.get("to") ?? ""),
      subject: String(formData.get("subject") ?? ""),
      body: String(formData.get("body") ?? ""),
    });

    const [{ data: application }, { data: profile }] = await Promise.all([
      supabase.from("applications").select("status, applied_at").eq("id", applicationId).single(),
      supabase.from("profiles").select("cv_path, cv_file_name").eq("id", user.id).single(),
    ]);
    if (!application) return { error: "Application not found." };
    if (!profile?.cv_path) throw new CvError("Please upload your CV first.");

    const config = googleOAuthConfig();
    const refreshToken = await getGmailRefreshToken(supabase, user.id);
    if (!refreshToken) return { error: "Please connect Gmail first." };

    const cv = await supabase.storage.from("cvs").download(profile.cv_path);
    if (cv.error) throw cv.error;

    const accessToken = await getAccessToken(config, refreshToken);
    const mime = buildMimeMessage({
      ...draft,
      attachment: { fileName: profile.cv_file_name ?? "CV.pdf", content: new Uint8Array(await cv.data.arrayBuffer()) },
    });
    await sendGmail(accessToken, mime);
    sentTo = draft.to;

    // Save what was actually sent and move the tracker forward (never backwards).
    const now = new Date();
    const changes: Record<string, string> = {
      apply_email: draft.to,
      email_subject: draft.subject,
      cover_letter: draft.body,
      sent_at: now.toISOString(),
    };
    if (application.status === "saved") changes.status = "applied";
    if (!application.applied_at) {
      changes.applied_at = now.toISOString();
      changes.follow_up_at = new Date(now.getTime() + FOLLOW_UP_DAYS * 86_400_000).toISOString();
    }
    const { error } = await supabase.from("applications").update(changes).eq("id", applicationId);
    if (error) console.error("Email sent, but saving the application failed", error);
  } catch (error) {
    if (error instanceof GmailError && error.code === "reconnect") {
      await supabase.from("gmail_connections").delete().eq("user_id", user.id);
      refresh();
    }
    return { error: userMessage(error) };
  }

  refresh();
  return { message: `Sent to ${sentTo} with your CV attached.` };
}

export async function disconnectGmail(): Promise<void> {
  const { user, supabase } = await requireUser();
  try {
    const refreshToken = await getGmailRefreshToken(supabase, user.id);
    if (refreshToken) await revokeToken(refreshToken);
  } catch {
    // Can't decrypt: nothing to revoke, just delete it below.
  }
  await supabase.from("gmail_connections").delete().eq("user_id", user.id);
  refresh();
}

// ---------- Tracker ----------

export async function updateStatus(applicationId: number, formData: FormData): Promise<void> {
  const { supabase } = await requireUser();
  const status = String(formData.get("status"));
  if (!STATUSES.includes(status as (typeof STATUSES)[number])) return;

  const changes: Record<string, string> = { status };
  if (status === "applied") {
    const { data } = await supabase.from("applications").select("applied_at").eq("id", applicationId).single();
    if (data && !data.applied_at) {
      const now = new Date();
      changes.applied_at = now.toISOString();
      changes.follow_up_at = new Date(now.getTime() + FOLLOW_UP_DAYS * 86_400_000).toISOString();
    }
  }

  await supabase.from("applications").update(changes).eq("id", applicationId);
  refresh();
}

export async function deleteApplication(applicationId: number): Promise<void> {
  const { supabase } = await requireUser();
  await supabase.from("applications").delete().eq("id", applicationId);
  redirect("/dashboard");
}
