"use client";

import { useActionState, useState } from "react";

import { gmailComposeUrl, mailtoUrl } from "@/lib/gmail";

import { disconnectGmail, sendApplicationEmail, type FormState } from "../actions";
import { FormMessage } from "./cv-upload-form";
import { SubmitButton } from "./submit-button";

const secondaryClass =
  "flex h-11 items-center justify-center rounded-xl border border-zinc-300 bg-white px-5 text-sm font-semibold text-zinc-800 hover:bg-zinc-50";

/**
 * Lets the user edit the AI email, then send it from their Gmail with the CV
 * attached (once Gmail is connected), or open it in Gmail / their email app.
 */
export function EmailComposer({
  applicationId,
  initialTo,
  initialSubject,
  initialBody,
  gmailAddress,
  cvFileName,
  sentAt,
}: {
  applicationId: number;
  initialTo: string;
  initialSubject: string;
  initialBody: string;
  gmailAddress: string | null;
  cvFileName: string | null;
  sentAt: string | null;
}) {
  const [to, setTo] = useState(initialTo);
  const [subject, setSubject] = useState(initialSubject);
  const [body, setBody] = useState(initialBody);
  const [copied, setCopied] = useState(false);
  const [state, sendAction] = useActionState<FormState, FormData>(
    sendApplicationEmail.bind(null, applicationId),
    {},
  );

  const draft = { to, subject, body };
  const inputClass =
    "w-full rounded-xl border border-zinc-300 bg-white px-3 text-base outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100";

  async function copyLetter() {
    await navigator.clipboard.writeText(`${subject}\n\n${body}`);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="flex flex-col gap-3">
      <form action={sendAction} className="flex flex-col gap-3">
        <label className="flex flex-col gap-1 text-sm font-medium text-zinc-700">
          To
          <input
            type="email"
            name="to"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            placeholder="hr@company.com"
            className={`${inputClass} h-11`}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium text-zinc-700">
          Subject
          <input
            name="subject"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            className={`${inputClass} h-11`}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium text-zinc-700">
          Email
          <textarea
            name="body"
            value={body}
            onChange={(e) => setBody(e.target.value)}
            rows={12}
            className={`${inputClass} py-3`}
          />
        </label>
        <p className="text-xs text-zinc-500">Read it and fix anything before sending.</p>

        {sentAt && (
          <p className="rounded-lg bg-zinc-100 px-3 py-2 text-sm text-zinc-700">
            Sent on{" "}
            {new Date(sentAt).toLocaleString("en-GB", {
              day: "numeric",
              month: "long",
              hour: "2-digit",
              minute: "2-digit",
              timeZone: "Asia/Karachi",
            })}
            . You can find it in your Gmail &ldquo;Sent&rdquo; folder.
          </p>
        )}

        {gmailAddress ? (
          <div className="flex flex-col gap-2">
            <SubmitButton pendingText="Sending..." disabled={!cvFileName}>
              {sentAt ? "Send again with my CV" : "Send with my CV attached"}
            </SubmitButton>
            <p className="text-xs text-zinc-500">
              {cvFileName ? (
                <>
                  From <strong>{gmailAddress}</strong> · Attachment: <strong>{cvFileName}</strong>
                </>
              ) : (
                "Upload your CV on the dashboard first."
              )}
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-2 rounded-xl bg-emerald-50 p-4">
            <p className="text-sm text-emerald-900">
              Connect your Gmail to send this email with your CV attached, straight from JobMate. We can only{" "}
              <strong>send</strong> email you approve; we can&rsquo;t read your inbox.
            </p>
            <a
              href={`/auth/gmail/connect?next=/applications/${applicationId}`}
              className="flex h-11 items-center justify-center rounded-xl bg-emerald-700 px-5 text-sm font-semibold text-white hover:bg-emerald-800"
            >
              Connect Gmail
            </a>
          </div>
        )}
        <FormMessage state={state} />
      </form>

      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        {to && (
          <>
            <a href={gmailComposeUrl(draft)} target="_blank" rel="noopener noreferrer" className={secondaryClass}>
              Open in Gmail (no CV)
            </a>
            <a href={mailtoUrl(draft)} className={secondaryClass}>
              Open in email app
            </a>
          </>
        )}
        <button type="button" onClick={copyLetter} className={secondaryClass}>
          {copied ? "Copied!" : "Copy"}
        </button>
      </div>

      {gmailAddress && (
        <form action={disconnectGmail}>
          <button type="submit" className="text-xs text-zinc-500 underline hover:text-red-700">
            Disconnect Gmail
          </button>
        </form>
      )}
    </div>
  );
}
