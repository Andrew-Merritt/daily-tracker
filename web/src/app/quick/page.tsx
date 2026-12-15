"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { getAuthHeaders } from "@/lib/authHeaders";
import { addDays, getLocalDateString } from "@/lib/dateUtils";
import { useToast } from "@/components/ui/Toast";
import { cn } from "@/lib/utils";

/**
 * Quick Add: one-tap logging for the metrics ticked in the "Quick" column on
 * /metrics. Meant to be pinned to the phone's Home screen (it is also a
 * shortcut in the web app manifest). Each tap saves that one metric for the
 * chosen day through /api/save-log, so it gets the same side effects as the
 * Today page (recalculation, achievements).
 */

type MetricType = "checkbox" | "number" | "score" | "count" | "time" | "hhmm" | "text";

type QuickMetric = {
  metric_id: string;
  metric_name: string;
  type: MetricType;
  group: string | null;
  min_value: number | null;
  max_value: number | null;
  preset_values_csv: string | null;
};

type Stored = { value: number | null; value_text: string | null };

/** Before this hour, the page opens on yesterday (late-night entries). */
const LATE_NIGHT_CUTOFF_HOUR = 4;

function pad(n: number) {
  return String(n).padStart(2, "0");
}

function minutesToHHMM(mins: number) {
  return `${pad(Math.floor(mins / 60) % 24)}:${pad(mins % 60)}`;
}

function formatClock(mins: number) {
  const h = Math.floor(mins / 60) % 24;
  const m = mins % 60;
  const suffix = h < 12 ? "am" : "pm";
  return `${h % 12 === 0 ? 12 : h % 12}:${pad(m)} ${suffix}`;
}

function formatDuration(mins: number) {
  const h = Math.floor(mins / 60);
  const m = Math.round(mins % 60);
  return h > 0 ? `${h}h ${pad(m)}m` : `${m}m`;
}

/** Minutes since midnight, rounded to 5 minutes and capped at 23:55 (same as the old phone script). */
function nowRoundedMinutes() {
  const d = new Date();
  const mins = Math.round((d.getHours() * 60 + d.getMinutes()) / 5) * 5;
  return Math.min(mins, 23 * 60 + 55);
}

/** "90", "1:30" or "1h30" → minutes. */
function parseDuration(raw: string): number | null {
  const t = raw.trim();
  if (!t) return null;
  const m = /^(\d{1,2})[:h](\d{1,2})m?$/i.exec(t);
  if (m) return Number(m[1]) * 60 + Number(m[2]);
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

function presets(m: QuickMetric): string[] {
  return (m.preset_values_csv ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

function displayValue(m: QuickMetric, s: Stored | undefined): string | null {
  if (!s) return null;
  if (m.type === "text") return s.value_text;
  if (s.value == null) return null;
  if (m.type === "checkbox") return s.value ? "Done" : "No";
  if (m.type === "hhmm") return formatClock(s.value);
  if (m.type === "time") return formatDuration(s.value);
  return String(s.value);
}

export default function QuickAddPage() {
  const { toast } = useToast();
  const today = getLocalDateString();
  const [date, setDate] = useState(() =>
    new Date().getHours() < LATE_NIGHT_CUTOFF_HOUR ? addDays(today, -1) : today
  );
  const [metrics, setMetrics] = useState<QuickMetric[] | null>(null);
  const [values, setValues] = useState<Record<string, Stored>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch("/api/config", { headers: await getAuthHeaders() });
        if (res.status === 401) {
          setError("signin");
          return;
        }
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const rows = (await res.json()) as Array<Record<string, unknown>>;
        const quick = rows
          .filter((r) => r.quick_add && (r.active ?? true) && !r.is_calculated)
          .sort(
            (a, b) =>
              ((a.group_order as number) ?? 1e9) - ((b.group_order as number) ?? 1e9) ||
              ((a.metric_order as number) ?? 1e9) - ((b.metric_order as number) ?? 1e9) ||
              String(a.metric_id).localeCompare(String(b.metric_id))
          )
          .map((r) => ({
            metric_id: String(r.metric_id),
            metric_name: String(r.metric_name ?? r.metric_id).replace(/\s*\[[0-9a-f]{8}\]$/, ""),
            type: r.type as MetricType,
            group: (r.group as string) ?? null,
            min_value: (r.min_value as number) ?? null,
            max_value: (r.max_value as number) ?? null,
            preset_values_csv: (r.preset_values_csv as string) ?? null,
          }));
        setMetrics(quick);
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      }
    })();
  }, []);

  const loadValues = useCallback(async (d: string) => {
    try {
      const res = await fetch(`/api/log?date=${d}`, { headers: await getAuthHeaders() });
      if (!res.ok) return;
      const rows = (await res.json()) as Array<{ metric_id: string; value: number | null; value_text: string | null }>;
      setValues(Object.fromEntries(rows.map((r) => [r.metric_id, { value: r.value, value_text: r.value_text }])));
    } catch {
      /* values are a convenience; logging still works */
    }
  }, []);

  useEffect(() => {
    setValues({});
    loadValues(date);
  }, [date, loadValues]);

  const save = useCallback(
    async (m: QuickMetric, value: number | null, valueText: string | null = null) => {
      if (value != null && m.type !== "checkbox" && m.type !== "hhmm") {
        if (m.min_value != null && value < m.min_value) {
          toast(`${m.metric_name}: must be ≥ ${m.min_value}`, "error");
          return false;
        }
        if (m.max_value != null && value > m.max_value) {
          toast(`${m.metric_name}: must be ≤ ${m.max_value}`, "error");
          return false;
        }
      }
      setBusy(m.metric_id);
      const prev = values[m.metric_id];
      setValues((v) => ({ ...v, [m.metric_id]: { value, value_text: valueText } }));
      try {
        const res = await fetch("/api/save-log", {
          method: "POST",
          headers: { "Content-Type": "application/json", ...(await getAuthHeaders()) },
          body: JSON.stringify({ date, entries: [{ metric_id: m.metric_id, value, value_text: valueText }] }),
        });
        const body = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(body.error || `HTTP ${res.status}`);
        const shown = displayValue(m, { value, value_text: valueText });
        toast(shown == null ? `${m.metric_name} cleared` : `${m.metric_name}: ${shown}`, "success");
        return true;
      } catch (e) {
        setValues((v) => {
          const next = { ...v };
          if (prev) next[m.metric_id] = prev;
          else delete next[m.metric_id];
          return next;
        });
        toast(`Not saved: ${e instanceof Error ? e.message : String(e)}`, "error");
        return false;
      } finally {
        setBusy(null);
      }
    },
    [date, values, toast]
  );

  const grouped = useMemo(() => {
    const out: Array<{ group: string; items: QuickMetric[] }> = [];
    for (const m of metrics ?? []) {
      const g = m.group ?? "Other";
      const last = out[out.length - 1];
      if (last && last.group === g) last.items.push(m);
      else out.push({ group: g, items: [m] });
    }
    return out;
  }, [metrics]);

  if (error === "signin") {
    return (
      <div className="py-10 text-center space-y-3">
        <p>Sign in to use Quick Add.</p>
        <Link href="/login?next=/quick" className="underline">Sign in</Link>
      </div>
    );
  }

  return (
    <div className="max-w-md mx-auto space-y-4 pb-10">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-xl font-semibold">Quick Add</h1>
        <div className="flex rounded-lg border p-0.5 text-sm" role="group" aria-label="Day">
          {[addDays(today, -1), today].map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => setDate(d)}
              aria-pressed={date === d}
              className={cn("px-3 py-1.5 rounded-md", date === d ? "bg-primary text-primary-foreground" : "text-muted-foreground")}
            >
              {d === today ? "Today" : "Yesterday"}
            </button>
          ))}
        </div>
      </div>

      {error && <p className="text-sm text-destructive">Could not load metrics: {error}</p>}
      {!metrics && !error && <p className="text-sm text-muted-foreground">Loading…</p>}
      {metrics && metrics.length === 0 && (
        <p className="text-sm text-muted-foreground">
          No metrics are ticked for Quick Add yet. Tick the <b>Quick</b> column on{" "}
          <Link href="/metrics" className="underline">Metrics</Link>.
        </p>
      )}

      {grouped.map(({ group, items }) => (
        <section key={group} className="space-y-2">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{group}</h2>
          {items.map((m) => (
            <QuickRow key={`${date}-${m.metric_id}`} m={m} stored={values[m.metric_id]} busy={busy === m.metric_id} save={save} />
          ))}
        </section>
      ))}
    </div>
  );
}

function QuickRow({
  m,
  stored,
  busy,
  save,
}: {
  m: QuickMetric;
  stored: Stored | undefined;
  busy: boolean;
  save: (m: QuickMetric, value: number | null, text?: string | null) => Promise<boolean>;
}) {
  const [draft, setDraft] = useState("");
  const shown = displayValue(m, stored);
  const cur = stored?.value ?? null;
  const btn = "h-11 min-w-11 px-3 rounded-lg text-sm font-medium disabled:opacity-50";
  const primary = cn(btn, "bg-primary text-primary-foreground");
  const outline = cn(btn, "border border-input");

  let controls: React.ReactNode;
  switch (m.type) {
    case "checkbox": {
      const done = cur === 1;
      controls = (
        <button type="button" disabled={busy} className={done ? outline : primary} onClick={() => save(m, done ? null : 1)}>
          {done ? "Undo" : "Done"}
        </button>
      );
      break;
    }
    case "hhmm":
      controls = (
        <>
          <input
            type="time"
            step={300}
            aria-label={`${m.metric_name} time`}
            className="h-11 rounded-lg border border-input bg-background px-2 text-sm"
            value={cur != null ? minutesToHHMM(cur) : ""}
            onChange={(e) => {
              const [h, mm] = e.target.value.split(":").map(Number);
              if (Number.isFinite(h) && Number.isFinite(mm)) save(m, h * 60 + mm);
            }}
          />
          <button type="button" disabled={busy} className={primary} onClick={() => save(m, nowRoundedMinutes())}>
            Now
          </button>
        </>
      );
      break;
    case "count":
      controls = (
        <>
          <button
            type="button"
            aria-label={`One less ${m.metric_name}`}
            disabled={busy || !cur}
            className={outline}
            onClick={() => save(m, cur && cur > 1 ? cur - 1 : null)}
          >
            −
          </button>
          <button type="button" aria-label={`One more ${m.metric_name}`} disabled={busy} className={primary} onClick={() => save(m, (cur ?? 0) + 1)}>
            +1
          </button>
        </>
      );
      break;
    default: {
      const chips = presets(m);
      const submit = async () => {
        if (m.type === "text") {
          if (!draft.trim()) return;
          if (await save(m, null, draft.trim())) setDraft("");
          return;
        }
        const n = m.type === "time" ? parseDuration(draft) : Number(draft);
        if (n == null || !Number.isFinite(n) || draft.trim() === "") return;
        if (await save(m, n)) setDraft("");
      };
      controls = (
        <form
          className="flex gap-2 w-full"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          {chips.length > 0 && m.type !== "text" ? (
            <div className="flex flex-wrap gap-1.5">
              {chips.map((c) => (
                <button key={c} type="button" disabled={busy} className={cn(outline, String(cur) === c && "bg-primary text-primary-foreground")} onClick={() => save(m, Number(c))}>
                  {c}
                </button>
              ))}
            </div>
          ) : (
            <>
              <input
                className="h-11 min-w-0 flex-1 rounded-lg border border-input bg-background px-3 text-sm"
                inputMode={m.type === "text" ? "text" : m.type === "time" ? "text" : "decimal"}
                placeholder={m.type === "time" ? "1:30 or 90" : m.type === "score" ? "1–10" : m.type === "text" ? "Add a note" : "Value"}
                aria-label={m.metric_name}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
              />
              <button type="submit" disabled={busy || !draft.trim()} className={primary}>
                Save
              </button>
            </>
          )}
        </form>
      );
    }
  }

  const wide = m.type !== "checkbox" && m.type !== "count" && m.type !== "hhmm";
  return (
    <div className={cn("rounded-xl border p-3", wide ? "space-y-2" : "flex items-center gap-3")}>
      <div className="min-w-0 flex-1">
        <div className="font-medium truncate">{m.metric_name}</div>
        <div className="text-sm text-muted-foreground truncate tabular-nums">{shown ?? "Not logged"}</div>
      </div>
      <div className="flex items-center gap-2">{controls}</div>
    </div>
  );
}
