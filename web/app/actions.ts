"use server";

import { refresh } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { AiError, getAiProvider } from "@/lib/ai";
import { analyzeJob, writeApplicationEmail } from "@/lib/ai/job-ai";
import { requireUser } from "@/lib/auth";
import { cleanText, MIN_JOB_TEXT } from "@/lib/job-text";
import { CvError, extractCvText, MAX_CV_BYTES } from "@/lib/pdf";
import { fetchJobText, JobLinkError } from "@/lib/safe-fetch";
import { createClient } from "@/lib/supabase/server";

export type FormState = { error?: string; message?: string };

type Supabase = Awaited<ReturnType<typeof createClient>>;

const STATUSES = ["saved", "applied", "interview", "rejected", "offer"] as const;
const FOLLOW_UP_DAYS = 7;

/** Errors we created on purpose carry a message that's safe to show the user. */
function userMessage(error: unknown): string {
  if (error instanceof AiError || error instanceof CvError || error instanceof JobLinkError) {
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

// ---------- Login ----------

export async function signInWithGoogle(): Promise<void> {
  const supabase = await createClient();
  const requestHeaders = await headers();
  const origin =
    requestHeaders.get("origin") ?? `https://${requestHeaders.get("x-forwarded-host") ?? requestHeaders.get("host")}`;

  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: `${origin}/auth/callback` },
  });
  if (error || !data.url) redirect("/?login=failed");
  redirect(data.url);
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
