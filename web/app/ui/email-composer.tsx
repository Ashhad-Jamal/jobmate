"use client";

import { useState } from "react";

import { gmailComposeUrl, mailtoUrl } from "@/lib/gmail";

/** Lets the user edit the AI email, then open it in Gmail (or their email app) to send. */
export function EmailComposer({
  initialTo,
  initialSubject,
  initialBody,
}: {
  initialTo: string;
  initialSubject: string;
  initialBody: string;
}) {
  const [to, setTo] = useState(initialTo);
  const [subject, setSubject] = useState(initialSubject);
  const [body, setBody] = useState(initialBody);
  const [copied, setCopied] = useState(false);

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
      <label className="flex flex-col gap-1 text-sm font-medium text-zinc-700">
        To
        <input
          type="email"
          value={to}
          onChange={(e) => setTo(e.target.value)}
          placeholder="hr@company.com"
          className={`${inputClass} h-11`}
        />
      </label>
      <label className="flex flex-col gap-1 text-sm font-medium text-zinc-700">
        Subject
        <input value={subject} onChange={(e) => setSubject(e.target.value)} className={`${inputClass} h-11`} />
      </label>
      <label className="flex flex-col gap-1 text-sm font-medium text-zinc-700">
        Email
        <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={12} className={`${inputClass} py-3`} />
      </label>
      <p className="text-xs text-zinc-500">Read it and fix anything before sending. Remember to attach your CV.</p>

      <div className="flex flex-col gap-2 sm:flex-row">
        {to ? (
          <>
            <a
              href={gmailComposeUrl(draft)}
              target="_blank"
              rel="noopener noreferrer"
              className="flex h-11 items-center justify-center rounded-xl bg-emerald-700 px-5 text-sm font-semibold text-white hover:bg-emerald-800"
            >
              Open in Gmail
            </a>
            <a
              href={mailtoUrl(draft)}
              className="flex h-11 items-center justify-center rounded-xl border border-zinc-300 bg-white px-5 text-sm font-semibold text-zinc-800 hover:bg-zinc-50"
            >
              Open in email app
            </a>
          </>
        ) : (
          <p className="text-sm text-zinc-600">No email address in this job post. Add one above, or copy the letter.</p>
        )}
        <button
          type="button"
          onClick={copyLetter}
          className="h-11 rounded-xl border border-zinc-300 bg-white px-5 text-sm font-semibold text-zinc-800 hover:bg-zinc-50"
        >
          {copied ? "Copied!" : "Copy"}
        </button>
      </div>
    </div>
  );
}
