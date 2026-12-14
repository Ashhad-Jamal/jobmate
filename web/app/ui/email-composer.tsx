"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import { cvDownloadName } from "@/lib/cv-file";
import { gmailComposeUrl, mailtoUrl } from "@/lib/gmail";

const CV_URL = "/cv";

/** Phones that can share a PDF to another app (e.g. the Gmail app) with the share sheet. */
function canShareFiles(): boolean {
  if (typeof navigator === "undefined" || !navigator.canShare || !window.matchMedia("(pointer: coarse)").matches) {
    return false;
  }
  return navigator.canShare({ files: [new File([""], "cv.pdf", { type: "application/pdf" })] });
}
const noSubscribe = () => () => {};

/** Saves the user's CV to their Downloads folder. */
function downloadCv(fileName: string) {
  const link = document.createElement("a");
  link.href = CV_URL;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
}

/**
 * Lets the user edit the AI email, then open it in Gmail (or their email app) to send.
 * Gmail links can't carry attachments, so "Open in Gmail" also downloads the CV for
 * the user to drop into the email. On phones, "Share with CV" attaches it directly.
 */
export function EmailComposer({
  initialTo,
  initialSubject,
  initialBody,
  cvFileName,
}: {
  initialTo: string;
  initialSubject: string;
  initialBody: string;
  cvFileName: string | null;
}) {
  const [to, setTo] = useState(initialTo);
  const [subject, setSubject] = useState(initialSubject);
  const [body, setBody] = useState(initialBody);
  const [copied, setCopied] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const canShare = useSyncExternalStore(noSubscribe, canShareFiles, () => false);
  const cvFile = useRef<File | null>(null);
  const fileName = cvDownloadName(cvFileName);

  // Load the CV ahead of time on phones: the share sheet must open right after the tap.
  useEffect(() => {
    if (!canShare || !cvFileName) return;
    fetch(CV_URL)
      .then((response) => (response.ok ? response.blob() : null))
      .then((blob) => {
        if (blob) cvFile.current = new File([blob], fileName, { type: "application/pdf" });
      })
      .catch(() => {});
  }, [canShare, cvFileName, fileName]);

  function openGmail() {
    if (!cvFileName) return;
    downloadCv(fileName);
    setNotice(`Your CV (${fileName}) was downloaded. In Gmail, click the paperclip 📎 or drag the file into the email.`);
  }

  async function shareWithCv() {
    if (!cvFile.current) {
      setNotice("Your CV is still loading. Please tap again in a moment.");
      return;
    }
    if (to) await navigator.clipboard.writeText(to).catch(() => {});
    try {
      await navigator.share({ files: [cvFile.current], title: subject, text: body });
      if (to) setNotice(`Choose Gmail, then paste the address (${to}) into the "To" field: we copied it for you.`);
    } catch {
      // The user closed the share sheet.
    }
  }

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
      <p className="text-xs text-zinc-500">
        Read it and fix anything before sending.{" "}
        {cvFileName
          ? "Gmail can't attach files from a link, so \"Open in Gmail\" also downloads your CV for you to attach."
          : "Upload your CV on the dashboard so you can attach it."}
      </p>

      <div className="flex flex-col gap-2 sm:flex-row">
        {to ? (
          <>
            <a
              href={gmailComposeUrl(draft)}
              target="_blank"
              rel="noopener noreferrer"
              onClick={openGmail}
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

      {cvFileName && (
        <div className="flex flex-col gap-2 sm:flex-row">
          {canShare && (
            <button
              type="button"
              onClick={shareWithCv}
              className="h-11 rounded-xl bg-emerald-700 px-5 text-sm font-semibold text-white hover:bg-emerald-800"
            >
              Share with CV attached
            </button>
          )}
          <a
            href={CV_URL}
            download={fileName}
            className="flex h-11 items-center justify-center rounded-xl border border-zinc-300 bg-white px-5 text-sm font-semibold text-zinc-800 hover:bg-zinc-50"
          >
            Download CV
          </a>
        </div>
      )}

      {notice && (
        <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
          {notice}
        </p>
      )}
    </div>
  );
}
