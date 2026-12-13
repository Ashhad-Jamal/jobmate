import { redirect } from "next/navigation";

import { createClient } from "./supabase/server";

type Supabase = Awaited<ReturnType<typeof createClient>>;
export type CurrentUser = { id: string; email: string | null };

/** The logged-in user, or null. getClaims() validates the session token, not just reads it. */
export async function readUser(supabase: Supabase): Promise<CurrentUser | null> {
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (!claims?.sub) return null;
  return { id: claims.sub, email: typeof claims.email === "string" ? claims.email : null };
}

export async function getCurrentUser(): Promise<CurrentUser | null> {
  return readUser(await createClient());
}

/** For pages and actions that need login: sends visitors to the home page. */
export async function requireUser(): Promise<{ user: CurrentUser; supabase: Supabase }> {
  const supabase = await createClient();
  const user = await readUser(supabase);
  if (!user) redirect("/login?login=required");
  return { user, supabase };
}
