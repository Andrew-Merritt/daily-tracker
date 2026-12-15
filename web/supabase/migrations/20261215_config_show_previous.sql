-- Per-metric flag: show the most recent earlier value as ghost (placeholder)
-- text in the metric's input on the Today page.
ALTER TABLE config
  ADD COLUMN IF NOT EXISTS show_previous boolean NOT NULL DEFAULT false;

-- Turn it on for weight and body fat to start with.
UPDATE config SET show_previous = true WHERE metric_id IN ('weight', 'bodyfat');
