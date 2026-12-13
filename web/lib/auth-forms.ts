// Checks for the sign-up / log-in forms, and friendly messages for Supabase Auth errors.

export const MIN_PASSWORD = 8;
export const MAX_PASSWORD = 72; // bcrypt (used by Supabase) ignores anything longer

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function normalizeEmail(value: unknown): string {
  return String(value ?? "").trim().toLowerCase();
}

/** Returns an error message, or null if the email is fine. */
export function checkEmail(email: string): string | null {
  if (!email) return "Please enter your email.";
  if (email.length > 254 || !EMAIL_PATTERN.test(email)) return "Please enter a valid email address.";
  return null;
}

/** Rules for a new password. Returns an error message, or null if it's fine. */
export function checkNewPassword(password: string, confirm?: string): string | null {
  if (password.length < MIN_PASSWORD) return `Your password needs at least ${MIN_PASSWORD} characters.`;
  if (password.length > MAX_PASSWORD) return `Your password can't be longer than ${MAX_PASSWORD} characters.`;
  if (!/[a-z]/i.test(password) || !/\d/.test(password)) return "Use at least one letter and one number.";
  if (confirm !== undefined && password !== confirm) return "The two passwords don't match.";
  return null;
}

/** Turns a Supabase Auth error code into a message for the user. */
export function authErrorMessage(code: string | undefined): string {
  switch (code) {
    case "invalid_credentials":
      return "Wrong email or password.";
    case "email_not_confirmed":
      return "Please confirm your email first. Check your inbox for the link we sent.";
    case "user_already_exists":
    case "email_exists":
      return "An account with this email already exists. Please log in.";
    case "weak_password":
      return "This password is too easy to guess. Please choose a stronger one.";
    case "same_password":
      return "Your new password must be different from the old one.";
    case "email_address_invalid":
      return "Please enter a valid email address.";
    case "over_email_send_rate_limit":
    case "over_request_rate_limit":
      return "Too many attempts. Please wait a few minutes and try again.";
    case "signup_disabled":
      return "New sign-ups are closed right now.";
    default:
      return "Something went wrong. Please try again.";
  }
}

/** Where the email link may send the user after logging them in (no open redirects). */
export function safeNextPath(path: string | null | undefined): string {
  return path === "/reset-password" ? "/reset-password" : "/dashboard";
}
