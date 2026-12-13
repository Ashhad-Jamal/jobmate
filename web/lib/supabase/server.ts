import { createServerClient } from "@supabase/ssr";
import { io } from "next/cache";
import { cookies } from "next/headers";

/**
 * Supabase client for Server Components and Server Actions.
 * It acts as the logged-in user (session from cookies), so Row Level Security
 * decides what they can read and write. Create a new one for every request.
 */
export async function createClient() {
  const cookieStore = await cookies();
  // Supabase checks the session's expiry against the current time (Date.now()).
  // io() tells Next.js that this happens at request time, never in a prerendered page.
  await io();

  return createServerClient(supabaseUrl(), supabaseKey(), {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Server Components can't set cookies. That's fine: proxy.ts
          // refreshes the session cookies on every request.
        }
      },
    },
  });
}

export function supabaseUrl(): string {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!url) throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL (see .env.example)");
  return url.replace(/\/rest\/v1\/?$/, "");
}

export function supabaseKey(): string {
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!key) throw new Error("Missing NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY (see .env.example)");
  return key;
}
