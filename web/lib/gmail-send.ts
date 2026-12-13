// Sending email from the user's own Gmail account, with their CV attached.
//
// Flow:
// 1. "Connect Gmail": the user agrees on Google's consent screen to let JobMate
//    send email for them (scope gmail.send: send only, it can't read their inbox).
// 2. Google gives us a refresh token, which we encrypt and store.
// 3. When sending: refresh token -> short-lived access token -> Gmail API send.

import { randomBytes } from "node:crypto";

export const GMAIL_SEND_SCOPE = "https://www.googleapis.com/auth/gmail.send";
const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const REVOKE_URL = "https://oauth2.googleapis.com/revoke";
const SEND_URL = "https://gmail.googleapis.com/upload/gmail/v1/users/me/messages/send?uploadType=media";
const TIMEOUT_MS = 15_000;

export const MAX_SUBJECT = 200;
export const MAX_BODY = 10_000;

type ErrorCode = "config" | "scope" | "reconnect" | "limit" | "input" | "other";

/** Errors with a message that is safe to show the user. */
export class GmailError extends Error {
  constructor(
    message: string,
    readonly code: ErrorCode = "other",
  ) {
    super(message);
    this.name = "GmailError";
  }
}

export type GoogleOAuthConfig = { clientId: string; clientSecret: string };

export function googleOAuthConfig(env: Record<string, string | undefined> = process.env): GoogleOAuthConfig {
  const clientId = env.GOOGLE_CLIENT_ID;
  const clientSecret = env.GOOGLE_CLIENT_SECRET;
  if (!clientId || !clientSecret || !env.GMAIL_TOKEN_KEY) {
    throw new GmailError("Sending with Gmail isn't set up on this site yet.", "config");
  }
  return { clientId, clientSecret };
}

// ---------- 1. Consent screen ----------

export function gmailConsentUrl(
  config: GoogleOAuthConfig,
  { redirectUri, state, loginHint }: { redirectUri: string; state: string; loginHint?: string | null },
): string {
  const params = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: `openid email ${GMAIL_SEND_SCOPE}`,
    access_type: "offline", // gives a refresh token, so we can send later
    prompt: "consent", // always return a refresh token, even on reconnect
    include_granted_scopes: "true",
    state,
  });
  if (loginHint) params.set("login_hint", loginHint);
  return `${AUTH_URL}?${params}`;
}

// ---------- 2. Code -> refresh token ----------

export async function exchangeCode(
  config: GoogleOAuthConfig,
  { code, redirectUri }: { code: string; redirectUri: string },
  fetchImpl: typeof fetch = fetch,
): Promise<{ refreshToken: string; email: string }> {
  const response = await fetchImpl(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: config.clientId,
      client_secret: config.clientSecret,
      redirect_uri: redirectUri,
      grant_type: "authorization_code",
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok) {
    console.error("Google token exchange failed", response.status, data.error);
    throw new GmailError("Google didn't accept the sign-in. Please try connecting Gmail again.");
  }

  // On Google's consent screen the user can untick "Send email on your behalf".
  const scopes = String(data.scope ?? "").split(" ");
  if (!scopes.includes(GMAIL_SEND_SCOPE)) {
    throw new GmailError("Please allow JobMate to send email on your behalf, otherwise we can't send.", "scope");
  }
  if (typeof data.refresh_token !== "string") {
    throw new GmailError("Google didn't give us permission to send later. Please try connecting Gmail again.");
  }
  const email = emailFromIdToken(data.id_token);
  if (!email) throw new GmailError("We couldn't read your Gmail address. Please try connecting Gmail again.");
  return { refreshToken: data.refresh_token, email };
}

/**
 * Reads the email from Google's ID token. We received it straight from Google's
 * token endpoint over HTTPS, so (per OpenID Connect) its signature needn't be checked.
 */
export function emailFromIdToken(idToken: unknown): string | null {
  if (typeof idToken !== "string") return null;
  try {
    const payload = JSON.parse(Buffer.from(idToken.split(".")[1] ?? "", "base64url").toString("utf8"));
    return typeof payload.email === "string" && payload.email_verified !== false ? payload.email : null;
  } catch {
    return null;
  }
}

// ---------- 3. Send ----------

export async function getAccessToken(
  config: GoogleOAuthConfig,
  refreshToken: string,
  fetchImpl: typeof fetch = fetch,
): Promise<string> {
  const response = await fetchImpl(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      refresh_token: refreshToken,
      client_id: config.clientId,
      client_secret: config.clientSecret,
      grant_type: "refresh_token",
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (response.ok && typeof data.access_token === "string") return data.access_token;

  // invalid_grant = the user removed access in their Google account, or the token expired.
  if (data.error === "invalid_grant") {
    throw new GmailError("Your Gmail connection has expired. Please connect Gmail again.", "reconnect");
  }
  console.error("Google token refresh failed", response.status, data.error);
  throw new GmailError("We couldn't reach Gmail. Please try again.");
}

/** Sends a ready MIME message. Returns Gmail's message id. */
export async function sendGmail(accessToken: string, mime: string, fetchImpl: typeof fetch = fetch): Promise<string> {
  const response = await fetchImpl(SEND_URL, {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "message/rfc822" },
    body: mime,
    signal: AbortSignal.timeout(30_000),
  });
  const data = (await response.json().catch(() => ({}))) as { id?: string; error?: { message?: string } };
  if (response.ok && data.id) return data.id;

  console.error("Gmail send failed", response.status, data.error?.message);
  if (response.status === 401 || response.status === 403) {
    throw new GmailError("Gmail refused to send. Please connect Gmail again.", "reconnect");
  }
  if (response.status === 429) {
    throw new GmailError("Gmail's sending limit was reached. Please try again later.", "limit");
  }
  if (response.status === 400) {
    throw new GmailError("Gmail couldn't send this email. Please check the address and try again.", "input");
  }
  throw new GmailError("Gmail didn't send the email. Please try again.");
}

/** Best effort: tells Google to cancel the permission. */
export async function revokeToken(token: string, fetchImpl: typeof fetch = fetch): Promise<void> {
  try {
    await fetchImpl(REVOKE_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ token }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (error) {
    console.warn("Google token revoke failed", error);
  }
}

// ---------- Building the email ----------

export type OutgoingEmail = {
  to: string;
  subject: string;
  body: string;
  attachment: { fileName: string; content: Uint8Array };
};

const EMAIL_PATTERN = /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[a-z]{2,}$/i;

/** Checks the form fields. Throws GmailError("input") with a message for the user. */
export function validateDraft(input: { to: string; subject: string; body: string }) {
  const to = input.to.trim();
  const subject = input.subject.replace(/\s+/g, " ").trim(); // also removes line breaks (header injection)
  const body = input.body.replace(/\r\n?/g, "\n").trim();

  if (!to) throw new GmailError("Please enter the email address to send to.", "input");
  if (to.length > 254 || !EMAIL_PATTERN.test(to)) {
    throw new GmailError("Please enter one valid email address in the To field.", "input");
  }
  if (!subject) throw new GmailError("Please add a subject.", "input");
  if (subject.length > MAX_SUBJECT) throw new GmailError(`The subject is too long (max ${MAX_SUBJECT} characters).`, "input");
  if (body.length < 20) throw new GmailError("The email is too short.", "input");
  if (body.length > MAX_BODY) throw new GmailError(`The email is too long (max ${MAX_BODY} characters).`, "input");
  return { to, subject, body };
}

/** A file name that is safe inside an email header. */
export function safeFileName(name: string | null | undefined): string {
  const base = (name ?? "")
    .replace(/\.pdf$/i, "")
    .replace(/[^\w\-. ()]/g, "_")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);
  return `${base || "CV"}.pdf`;
}

function base64Lines(data: Uint8Array | string): string {
  const encoded = Buffer.from(data).toString("base64");
  return encoded.match(/.{1,76}/g)?.join("\r\n") ?? "";
}

/** RFC 2822 email: a plain-text part plus the PDF attachment. */
export function buildMimeMessage(email: OutgoingEmail, boundary = `jobmate_${randomBytes(12).toString("hex")}`): string {
  const { to, subject, body } = validateDraft(email);
  const fileName = safeFileName(email.attachment.fileName);
  const encodedSubject = `=?UTF-8?B?${Buffer.from(subject, "utf8").toString("base64")}?=`;

  return [
    `To: ${to}`,
    `Subject: ${encodedSubject}`,
    "MIME-Version: 1.0",
    `Content-Type: multipart/mixed; boundary="${boundary}"`,
    "",
    `--${boundary}`,
    'Content-Type: text/plain; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    base64Lines(body.replace(/\n/g, "\r\n")),
    `--${boundary}`,
    `Content-Type: application/pdf; name="${fileName}"`,
    `Content-Disposition: attachment; filename="${fileName}"`,
    "Content-Transfer-Encoding: base64",
    "",
    base64Lines(email.attachment.content),
    `--${boundary}--`,
    "",
  ].join("\r\n");
}

// ---------- Connect flow helpers ----------

/** Cookie that holds the random "state" value while the user is on Google's consent screen. */
export const GMAIL_STATE_COOKIE = "jobmate_gmail_state";

/** Only our own pages are allowed as the place to return to (no open redirects). */
export function safeReturnPath(path: string | null | undefined): string {
  return path && /^\/(dashboard|applications\/\d{1,18})$/.test(path) ? path : "/dashboard";
}
