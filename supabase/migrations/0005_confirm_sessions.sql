-- Closeby: two-sided confirmation (docs/decisions/0004-two-sided-confirmation.md).
-- Run after 0004 in Supabase → SQL Editor (project "closeby").
--
-- The handshake itself: buyer and seller hold their button and the deal closes only when
-- their presses overlap for three seconds. Both phones report several times a second and
-- this row is where the two reports meet. It is scratch state, not a record of the deal:
-- Solana still decides whether the money moves, and `confirmed` here only means the web
-- app may now ask the buyer's wallet to sign `confirm_handover`.
--
-- Access is the same as everywhere else (docs/decisions/0001): only the Next.js server,
-- with the secret key. anon/authenticated get nothing.

create table if not exists public.confirm_sessions (
  deal_id           text primary key check (deal_id ~ '^[0-9]{1,20}$'),

  -- When each side's current press began, and when we last heard from it. Null `pressed_at`
  -- means that side is not holding. Silence longer than STALE_MS (apps/web/lib/confirm/hold.ts)
  -- counts as letting go, which is why `seen_at` matters as much as `pressed_at`.
  buyer_pressed_at  timestamptz,
  buyer_seen_at     timestamptz,
  seller_pressed_at timestamptz,
  seller_seen_at    timestamptz,

  status            text not null default 'idle' check (status in ('idle', 'holding', 'confirmed')),
  confirmed_at      timestamptz,

  -- Both phones write this row 6-7 times a second, so every write is a compare-and-set on
  -- this number (apps/web/lib/confirm/session.ts). It also makes the move to 'confirmed'
  -- happen exactly once, however many reports land at the same instant.
  version           bigint not null default 0,
  updated_at        timestamptz not null default now()
);

alter table public.confirm_sessions enable row level security;
revoke all on public.confirm_sessions from anon, authenticated;
grant  all on public.confirm_sessions to service_role;
