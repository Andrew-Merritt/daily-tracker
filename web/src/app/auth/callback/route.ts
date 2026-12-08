import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabaseServer";
import { isEmailAllowed } from "@/lib/allowlist";

/**
 * Landing point for "Continue with Google". Supabase redirects here with a
 * PKCE ?code= after Google approves; we trade it for a session cookie, then
 * apply the email allowlist before letting the user in.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const next = safeNext(url.searchParams.get("next"));
  const loginUrl = (error: string) =>
    new URL(`/login?error=${encodeURIComponent(error)}`, url.origin);

  // Supabase forwards provider errors (e.g. user cancelled) as query params.
  const providerError = url.searchParams.get("error_description") || url.searchParams.get("error");
  if (providerError) {
    console.warn("[auth/callback] provider error:", providerError);
    return NextResponse.redirect(loginUrl("google_failed"));
  }

  if (!code) {
    console.warn("[auth/callback] missing code");
    return NextResponse.redirect(loginUrl("google_failed"));
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.exchangeCodeForSession(code);
  if (error || !data.user) {
    console.error("[auth/callback] code exchange failed:", error?.message);
    return NextResponse.redirect(loginUrl("google_failed"));
  }

  if (!isEmailAllowed(data.user.email)) {
    await supabase.auth.signOut();
    return NextResponse.redirect(loginUrl("not_allowed"));
  }

  console.log(`[auth/callback] signed in ${data.user.email} → ${next}`);
  return NextResponse.redirect(new URL(next, url.origin));
}

/** Same-origin relative paths only, so ?next= can't bounce to another site. */
function safeNext(next: string | null): string {
  if (!next || !next.startsWith("/") || next.startsWith("//")) return "/";
  return next;
}
