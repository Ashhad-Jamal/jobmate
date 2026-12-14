import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

import { supabaseKey, supabaseUrl } from "./server";

/**
 * Runs before every page request (see proxy.ts). Login sessions expire after
 * about an hour; this refreshes them and writes the new cookies back, so the
 * user stays logged in.
 */
export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(supabaseUrl(), supabaseKey(), {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) response.cookies.set(name, value, options);
      },
    },
  });

  // Reading the claims validates the session and triggers a refresh if needed.
  const { data } = await supabase.auth.getClaims();

  // Logged-out visitors on private pages go straight to the login page.
  const isPrivatePage = PRIVATE_PATHS.some((path) => request.nextUrl.pathname.startsWith(path));
  if (isPrivatePage && !data?.claims?.sub) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "?login=required";
    return NextResponse.redirect(url);
  }

  // Already logged in: skip the log-in and sign-up pages.
  if (AUTH_PAGES.includes(request.nextUrl.pathname) && data?.claims?.sub) {
    const url = request.nextUrl.clone();
    url.pathname = "/dashboard";
    url.search = "";
    const redirect = NextResponse.redirect(url);
    for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie); // keep a refreshed session
    return redirect;
  }
  return response;
}

const PRIVATE_PATHS = ["/dashboard", "/applications", "/reset-password"];
const AUTH_PAGES = ["/login", "/signup"];
