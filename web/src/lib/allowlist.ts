// Server-side gate on who may use the app, independent of how they signed in
// (Google or email + password). Supabase will happily create an account for
// anyone, so the allowlist — not account existence — is what grants access.
//
// ALLOWED_EMAILS is a comma-separated list, e.g. "a@gmail.com, b@gmail.com".
// It fails closed: if the variable is missing or empty, nobody gets in.

function parseAllowlist(): Set<string> {
  const raw = process.env.ALLOWED_EMAILS ?? "";
  return new Set(
    raw
      .split(",")
      .map((e) => e.trim().toLowerCase())
      .filter((e) => e.length > 0)
  );
}

export function isEmailAllowed(email: string | null | undefined): boolean {
  const allowlist = parseAllowlist();
  if (allowlist.size === 0) {
    console.error(
      "[allowlist] ALLOWED_EMAILS is not set — denying all access. Set it in the Vercel project env vars."
    );
    return false;
  }
  if (!email) return false;
  const allowed = allowlist.has(email.trim().toLowerCase());
  if (!allowed) {
    console.warn(`[allowlist] denied: ${email}`);
  }
  return allowed;
}
