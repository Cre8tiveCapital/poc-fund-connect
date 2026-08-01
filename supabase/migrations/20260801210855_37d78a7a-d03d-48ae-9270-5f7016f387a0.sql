ALTER TABLE public.donations
  ADD COLUMN IF NOT EXISTS message_hidden boolean NOT NULL DEFAULT false;