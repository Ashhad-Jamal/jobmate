import { randomBytes } from "node:crypto";

import { NextResponse, type NextRequest } from "next/server";

import { readUser } from "@/lib/auth";
import {
  GMAIL_STATE_COOKIE,
  gmailConsentUrl,
  GmailError,
  googleOAuthConfig,
  safeReturnPath,
} from "@/lib/gmail-send";
import { createClient } from "@/lib/supabase/server";

// "Connect Gmail" button: sends the user to Google's consent screen.
// A random `state` value goes in a cookie and in the URL; the callback checks
// they match, so nobody can trick a user into connecting someone else's Gmail.
export async function GET(request: NextRequest) {
  const { origin, searchParams } = request.nextUrl;
  const returnTo = safeReturnPath(searchParams.get("next"));

  const user = await readUser(await createClient());
  if (!user) return NextResponse.redirect(`${origin}/login?login=required`);

  let config;
  try {
    config = googleOAuthConfig();
  } catch (error) {
    if (error instanceof GmailError) return NextResponse.redirect(`${origin}${returnTo}?gmail=unavailable`);
    throw error;
  }

  const state = randomBytes(24).toString("base64url");
  const response = NextResponse.redirect(
    gmailConsentUrl(config, { redirectUri: `${origin}/auth/gmail/callback`, state, loginHint: user.email }),
  );
  response.cookies.set(GMAIL_STATE_COOKIE, `${state}|${returnTo}`, {
    httpOnly: true,
    sameSite: "lax",
    secure: origin.startsWith("https://"),
    path: "/auth/gmail",
    maxAge: 600,
  });
  return response;
}
