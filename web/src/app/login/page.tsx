"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { supabaseBrowser } from "@/lib/supabaseBrowser";

export default function LoginPage() {
  return (
    <main className="min-h-screen flex items-center justify-center bg-muted px-4">
      <div className="w-full max-w-sm space-y-6">
        {/* Pitch */}
        <div className="text-center space-y-2">
          <h1 className="text-2xl font-bold">Daily Tracker</h1>
          <p className="text-sm text-muted-foreground">
            Track your daily habits, workouts, reading, and more.
          </p>
          <ul className="text-xs text-muted-foreground space-y-0.5 text-left mx-auto max-w-[260px]">
            <li>&#8226; Daily metrics & habit tracking</li>
            <li>&#8226; Workout logging with exercise library</li>
            <li>&#8226; Book reading log & stats</li>
            <li>&#8226; Trends, insights, and streaks</li>
          </ul>
        </div>

        {/* Card */}
        <div className="bg-card border rounded-xl p-6 shadow-sm space-y-4">
          <Suspense fallback={null}>
            <LoginErrorBanner />
          </Suspense>
          <GoogleSignInButton />
          <div className="flex items-center gap-3 text-muted-foreground text-xs">
            <div className="flex-1 h-px bg-border" />
            <span>or use email</span>
            <div className="flex-1 h-px bg-border" />
          </div>
          <LoginForm />
        </div>

        {/* Request Access */}
        <RequestAccessSection />
      </div>
    </main>
  );
}

/**
 * Where to land after signing in. Only same-origin relative paths are honoured,
 * so a crafted ?next= cannot bounce someone off to another site.
 */
function safeNextParam(): string {
  if (typeof window === "undefined") return "/";
  const next = new URLSearchParams(window.location.search).get("next");
  if (!next || !next.startsWith("/") || next.startsWith("//")) return "/";
  return next;
}

const LOGIN_ERRORS: Record<string, string> = {
  not_allowed:
    "That account isn't on the access list for Daily Tracker. Ask Andrew to add your email.",
  google_failed: "Google sign-in didn't complete. Please try again.",
};

/* ---------- Error from a redirect (?error=) ---------- */
function LoginErrorBanner() {
  const code = useSearchParams().get("error");
  const text = code ? LOGIN_ERRORS[code] : undefined;
  if (!text) return null;
  return <div className="text-xs text-center text-red-600">{text}</div>;
}

/* ---------- Google ---------- */
function GoogleSignInButton() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleClick() {
    setLoading(true);
    setError(null);
    const redirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent(
      safeNextParam()
    )}`;
    const { error } = await supabaseBrowser.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo },
    });
    // On success the browser navigates away to Google; we only land here on failure.
    if (error) {
      console.error("[login] Google sign-in failed to start:", error.message);
      setError(error.message);
      setLoading(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        disabled={loading}
        className="w-full py-2 rounded border bg-white text-black text-sm font-medium hover:bg-gray-50 disabled:opacity-50"
      >
        {loading ? "Redirecting to Google..." : "Continue with Google"}
      </button>
      {error && <div className="text-xs text-center text-red-600">{error}</div>}
    </>
  );
}

/* ---------- Login Form ---------- */
function LoginForm() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [status, setStatus] = useState<"idle" | "loading" | "error">("idle");
  const [message, setMessage] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setStatus("loading");
    setMessage(null);
    try {
      const { error } = await supabaseBrowser.auth.signInWithPassword({
        email,
        password,
      });
      if (error) {
        setStatus("error");
        setMessage(error.message || "Login failed");
        return;
      }
      setStatus("idle");
      window.location.href = safeNextParam();
    } catch (err: unknown) {
      setStatus("error");
      setMessage(err instanceof Error ? err.message : String(err));
    }
  }

  return (
    <>
      <form onSubmit={handleSubmit} className="space-y-3">
        <div>
          <label className="block text-xs mb-1">Email</label>
          <input
            type="email"
            required
            className="border rounded w-full p-2 text-sm"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>
        <div>
          <label className="block text-xs mb-1">Password</label>
          <input
            type="password"
            required
            className="border rounded w-full p-2 text-sm"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>
        <button
          type="submit"
          disabled={status === "loading"}
          className="w-full py-2 rounded bg-black text-white text-sm disabled:opacity-50"
        >
          {status === "loading" ? "Signing in..." : "Sign in"}
        </button>
      </form>

      {message && (
        <div className="text-xs text-center text-red-600">{message}</div>
      )}

      <div className="text-center">
        <Link
          href="/forgot-password"
          className="text-xs text-muted-foreground hover:text-foreground underline"
        >
          Forgot password?
        </Link>
      </div>
    </>
  );
}

/* ---------- Request Access ---------- */
function RequestAccessSection() {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [status, setStatus] = useState<"idle" | "loading" | "sent">("idle");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setStatus("loading");
    try {
      await fetch("/api/auth/request-access", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, name, message }),
      });
      setStatus("sent");
    } catch {
      setStatus("sent"); // show sent anyway to prevent enumeration
    }
  }

  if (status === "sent") {
    return (
      <div className="text-center text-sm text-muted-foreground">
        Request sent! We&apos;ll be in touch.
      </div>
    );
  }

  return (
    <div className="text-center space-y-2">
      <div className="flex items-center gap-3 text-muted-foreground text-xs">
        <div className="flex-1 h-px bg-border" />
        <span>or</span>
        <div className="flex-1 h-px bg-border" />
      </div>

      {!open ? (
        <button
          onClick={() => setOpen(true)}
          className="text-sm text-muted-foreground hover:text-foreground underline"
        >
          Don&apos;t have access? Request it
        </button>
      ) : (
        <form
          onSubmit={handleSubmit}
          className="bg-card border rounded-xl p-4 space-y-3 text-left shadow-sm"
        >
          <p className="text-sm font-medium">Request Access</p>
          <div>
            <label className="block text-xs mb-1">Name</label>
            <input
              type="text"
              className="border rounded w-full p-2 text-sm"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div>
            <label className="block text-xs mb-1">
              Email <span className="text-red-500">*</span>
            </label>
            <input
              type="email"
              required
              className="border rounded w-full p-2 text-sm"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
          <div>
            <label className="block text-xs mb-1">Message (optional)</label>
            <textarea
              rows={2}
              className="border rounded w-full p-2 text-sm resize-none"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
            />
          </div>
          <button
            type="submit"
            disabled={status === "loading"}
            className="w-full py-2 rounded bg-black text-white text-sm disabled:opacity-50"
          >
            {status === "loading" ? "Sending..." : "Send Request"}
          </button>
        </form>
      )}
    </div>
  );
}
