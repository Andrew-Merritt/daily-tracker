# Quick Add (phone one-tap logging)

## Quick Add page (current)

- **/quick** lists every active, non-calculated metric ticked in the **Quick** column on /metrics,
  in Today-page order and grouped the same way. It uses the normal signed-in session, so no API key.
- Controls by type: checkbox → Done/Undo; hhmm → Now (rounded to 5 min, capped 23:55) or a time picker;
  count → +1 / −; number, score, time → a value box, or chips when the metric has preset values;
  text → a note box. Each tap saves that one metric through `/api/save-log` (same side effects as Today).
- A Today / Yesterday switch picks the day. Before 04:00 the page opens on Yesterday.
- **Phone setup (Android, Chrome):** open the app → menu → *Add to Home screen* / *Install app*, then
  long-press the Daily Tracker icon and drag the **Quick Add** shortcut onto the Home screen.
  Or open /quick in Chrome and use *Add to Home screen* on that page.
- The Quick column now allows every non-calculated type. The old HTTP Shortcuts script below only
  understands checkbox and hhmm, so retire it once /quick is on the Home screen.

## HTTP Shortcuts script (previous approach)

- **/metrics → "Quick" column** (`config.quick_add`, migration `20261013_config_quick_add.sql`).
  Only `hhmm` and `checkbox` metrics that aren't calculated can be ticked.
- **`GET /api/ai/metrics`** (the `listMetrics` agent tool) returns `quick_add` for each metric, in Today-page order.
- **Phone:** a Scripting Shortcut in *HTTP Request Shortcuts* (Waboodoo, Android) uses a read + write
  `dt_…` API key (Settings → API Keys, "Quick Buttons"). Tapping it:
  1. fetches `/api/ai/metrics` and keeps the metrics with `quick_add` set
  2. shows them as a pick list
  3. POSTs the pick to `/api/ai/log` with the phone's local date.
     Checkbox metrics are sent as `1`. `hhmm` metrics are sent as minutes since midnight,
     rounded to the nearest 5 minutes and capped at 23:55.
- The script lives on the phone. A copy with setup steps is at
  https://claude.ai/artifact/M3jiqRTZvVySgdr12HpZXY (private to the owner's Claude account).

Known behavior:
- Logging the same metric twice the same day overwrites the first value. That's intentional for retimes.
- There's no offline queue. If the request fails the toast says so and nothing is saved.

## Later

1. **After-midnight date rule.** `eat_finish` or `sleep_time` tapped after midnight lands on the new
   calendar day. Decide the cutoff hour (e.g. before 04:00 counts as the previous day) and which metrics
   it applies to. Then add it to the phone script, or make it a per-metric setting so the server or
   script can read it.
2. **"+1" for count metrics** (fish_oil, potassium, d3+k2, poops, alcohol, …). `logMetrics` overwrites
   values, so add an `increment: true` option to it in `lib/agent/tools/log.ts` (read the current value,
   then add). After that, allow `count` in the Quick column and have the script send increments.
3. **Option B: a separate one-tap icon per metric.** Each ticked metric gets its own home-screen icon,
   e.g. in a launcher folder, so logging is one tap with no pick list. These icons are set up on the
   phone in HTTP Request Shortcuts. /metrics could offer a downloadable import file to generate them,
   but that ties us to the app's export format, which could change between versions.
