import { timingSafeEqual } from "node:crypto";

import { NextResponse, type NextRequest } from "next/server";

import { readUser } from "@/lib/auth";
import { exchangeCode, GMAIL_STATE_COOKIE, GmailError, googleOAuthConfig, safeReturnPath } from "@/lib/gmail-send";
import { createClient } from "@/lib/supabase/server";
import { encryptSecret } from "@/lib/token-crypto";

function sameState(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

// Google sends the user back here after the consent screen.
export async function GET(request: NextRequest) {
  const { origin, searchParams } = request.nextUrl;
  const [savedState = "", savedPath] = (request.cookies.get(GMAIL_STATE_COOKIE)?.value ?? "").split("|");
  const returnTo = safeReturnPath(savedPath);

  const finish = (result: string) => {
    const response = NextResponse.redirect(`${origin}${returnTo}?gmail=${result}`);
    response.cookies.set(GMAIL_STATE_COOKIE, "", { path: "/auth/gmail", maxAge: 0 });
    return response;
  };

  const state = searchParams.get("state") ?? "";
  if (!savedState || !sameState(state, savedState)) return finish("failed");
  if (searchParams.get("error")) return finish("cancelled"); // user pressed Cancel on Google's screen
  const code = searchParams.get("code");
  if (!code) return finish("failed");

  const supabase = await createClient();
  const user = await readUser(supabase);
  if (!user) return NextResponse.redirect(`${origin}/login?login=required`);

  try {
    const { refreshToken, email } = await exchangeCode(googleOAuthConfig(), {
      code,
      redirectUri: `${origin}/auth/gmail/callback`,
    });
    const { error } = await supabase.from("gmail_connections").upsert({
      user_id: user.id,
      gmail_address: email,
      refresh_token_enc: encryptSecret(refreshToken, user.id),
      connected_at: new Date().toISOString(),
    });
    if (error) throw error;
  } catch (error) {
    if (error instanceof GmailError && error.code === "scope") return finish("noscope");
    console.error("Connecting Gmail failed", error);
    return finish("failed");
  }
  return finish("connected");
}
