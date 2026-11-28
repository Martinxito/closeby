-- Closeby: AI note about a digital file, shown to the buyer before paying
-- (docs/decisions/0004-ai-file-check.md). Run after 0004 in Supabase → SQL Editor.
--
-- Shape (apps/web/lib/file-check.ts):
--   { verdict: 'matches' | 'partial' | 'mismatch', summary, content_hash, model, checked_at }
-- content_hash is the SHA-256 of the checked file; the page only shows the note when it
-- equals deals.content_hash, which the escrow order on Solana commits to.

alter table public.deals
  add column if not exists file_check jsonb;
