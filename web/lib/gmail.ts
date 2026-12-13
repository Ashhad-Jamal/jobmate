// "Open in Gmail" works without Gmail API approval: we open Gmail's compose
// screen with the fields filled in, and the user presses Send themselves.

export type EmailDraft = {
  to: string;
  subject: string;
  body: string;
};

/** Gmail web compose window (desktop, or the Gmail website on a phone). */
export function gmailComposeUrl({ to, subject, body }: EmailDraft): string {
  const params = [
    "view=cm",
    "fs=1",
    `to=${encodeURIComponent(to)}`,
    `su=${encodeURIComponent(subject)}`,
    `body=${encodeURIComponent(body)}`,
  ];
  return `https://mail.google.com/mail/?${params.join("&")}`;
}

/** The phone's default email app (often the Gmail app on Android). */
export function mailtoUrl({ to, subject, body }: EmailDraft): string {
  return `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
