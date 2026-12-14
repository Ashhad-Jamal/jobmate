"use client";

import { useState } from "react";

const inputClass =
  "w-full rounded-xl border border-zinc-300 bg-white px-3 text-base outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100";
const labelClass = "flex flex-col gap-1 text-sm font-medium text-zinc-700";

/** A button that copies text and shows "Copied!" for 2 seconds. */
function CopyButton({ text, label, primary = false }: { text: string; label: string; primary?: boolean }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <button
      type="button"
      onClick={copy}
      disabled={!text.trim()}
      className={`h-11 rounded-xl px-5 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50 ${
        primary
          ? "bg-emerald-700 text-white hover:bg-emerald-800"
          : "border border-zinc-300 bg-white text-zinc-800 hover:bg-zinc-50"
      }`}
    >
      {copied ? "Copied!" : label}
    </button>
  );
}

/** The AI email: the user can edit it, then copy it into their email. */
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

  return (
    <div className="flex flex-col gap-3">
      <label className={labelClass}>
        Send to
        <input
          type="email"
          value={to}
          onChange={(e) => setTo(e.target.value)}
          placeholder="hr@company.com"
          className={`${inputClass} h-11`}
        />
      </label>
      <label className={labelClass}>
        Subject
        <input value={subject} onChange={(e) => setSubject(e.target.value)} className={`${inputClass} h-11`} />
      </label>
      <label className={labelClass}>
        Email
        <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={12} className={`${inputClass} py-3`} />
      </label>
      <p className="text-xs text-zinc-500">Read it and fix anything, then copy it into your email and attach your CV.</p>
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        <CopyButton text={body} label="Copy email" primary />
        <CopyButton text={subject} label="Copy subject" />
        {to && <CopyButton text={to} label="Copy address" />}
      </div>
    </div>
  );
}

/** The AI cover letter: the user can edit it, then copy it. */
export function CoverLetterEditor({ initialLetter }: { initialLetter: string }) {
  const [letter, setLetter] = useState(initialLetter);

  return (
    <div className="flex flex-col gap-3">
      <label className={labelClass}>
        Cover letter
        <textarea
          value={letter}
          onChange={(e) => setLetter(e.target.value)}
          rows={18}
          className={`${inputClass} py-3`}
        />
      </label>
      <p className="text-xs text-zinc-500">
        Replace [Date] and fix anything, then paste it into your email, a Word document or the job portal.
      </p>
      <div>
        <CopyButton text={letter} label="Copy cover letter" primary />
      </div>
    </div>
  );
}
