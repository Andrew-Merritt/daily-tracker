import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { isEmailAllowed } from "@/lib/allowlist";

// Cookie options for persistent sessions (30 days)
const COOKIE_OPTIONS = {
  maxAge: 60 * 60 * 24 * 30, // 30 days in seconds
  path: "/",
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
};

export async function middleware(request: NextRequest) {
  let supabaseResponse = NextResponse.next({
    request,
  });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          );
          supabaseResponse = NextResponse.next({
            request,
          });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, {
              ...options,
              ...COOKIE_OPTIONS,
            })
          );
        },
      },
    }
  );

  // IMPORTANT: Do not run code between createServerClient and
  // supabase.auth.getUser(). A simple mistake could make your app
  // very slow due to multiple session refreshes.

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { pathname } = request.nextUrl;
  const isApi = pathname.startsWith("/api");

  // Allowlist gate for cookie sessions. Supabase lets anyone create an
  // account, so a valid session alone is not enough to use the app.
  if (user && !isEmailAllowed(user.email)) {
    if (isApi) {
      return NextResponse.json({ error: "Account not allowed" }, { status: 403 });
    }
    // signOut() clears the auth cookies through setAll → supabaseResponse.
    await supabase.auth.signOut();
    if (pathname.startsWith("/login")) return supabaseResponse;
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "?error=not_allowed";
    const redirect = NextResponse.redirect(url);
    supabaseResponse.cookies.getAll().forEach((c) => redirect.cookies.set(c));
    return redirect;
  }

  // Allowlist gate for API calls carrying a Supabase session JWT and no
  // cookie (the browser sends both; a script holding only a token sends just
  // this). Opaque agent tokens and cron secrets aren't JWTs, so they skip
  // this and are checked by their own routes.
  if (!user && isApi) {
    const token = request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
    if (token && token.split(".").length === 3) {
      const { data } = await supabase.auth.getClaims(token);
      const email = data?.claims.email;
      if (data && !isEmailAllowed(email)) {
        return NextResponse.json({ error: "Account not allowed" }, { status: 403 });
      }
    }
  }

  // If no user and not on login page, redirect to login.
  // /oauth/* is excluded: the consent screen renders its own sign-in prompt so
  // the authorization request's query parameters survive the round trip.
  if (
    !user &&
    !request.nextUrl.pathname.startsWith("/login") &&
    !request.nextUrl.pathname.startsWith("/forgot-password") &&
    !request.nextUrl.pathname.startsWith("/reset-password") &&
    !request.nextUrl.pathname.startsWith("/auth/callback") &&
    !request.nextUrl.pathname.startsWith("/oauth") &&
    !request.nextUrl.pathname.startsWith("/.well-known") &&
    !request.nextUrl.pathname.startsWith("/api") &&
    !request.nextUrl.pathname.startsWith("/_next") &&
    !request.nextUrl.pathname.includes(".")
  ) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    return NextResponse.redirect(url);
  }

  return supabaseResponse;
}

export const config = {
  matcher: [
    /*
     * Match all request paths except:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     * - public folder
     */
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
