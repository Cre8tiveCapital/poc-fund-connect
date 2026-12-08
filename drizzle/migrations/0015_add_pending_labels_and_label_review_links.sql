ALTER TABLE public.campaigns
  ADD COLUMN IF NOT EXISTS pending_labels jsonb DEFAULT NULL;

COMMENT ON COLUMN public.campaigns.pending_labels IS
  'Creator custom donation labels, up to 7 entries: {position 0-6, text, status pending|approved|rejected, moderation_log_id uuid|null, created_at}. Only approved entries are shown to donors. donation_labels holds AI labels only.';

ALTER TABLE public.campaigns
  ADD CONSTRAINT campaigns_pending_labels_shape
  CHECK (pending_labels IS NULL OR (jsonb_typeof(pending_labels) = 'array' AND jsonb_array_length(pending_labels) <= 7));

ALTER TABLE public.moderation_log
  ADD COLUMN IF NOT EXISTS campaign_id uuid NULL REFERENCES public.campaigns(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS label_position integer NULL;

ALTER TABLE public.moderation_log
  ADD CONSTRAINT moderation_log_label_position_range
  CHECK (label_position IS NULL OR (label_position >= 0 AND label_position <= 6));

CREATE INDEX IF NOT EXISTS idx_modlog_campaign ON public.moderation_log (campaign_id) WHERE campaign_id IS NOT NULL;