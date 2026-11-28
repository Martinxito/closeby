-- Closeby: the release takes both signatures
-- (docs/decisions/0007-release-takes-both-signatures.md).
-- Run after 0007 in Supabase → SQL Editor (project "closeby").
--
-- `confirm_handover` now requires the buyer AND the seller to sign the same transaction, on
-- two different phones. Somewhere those two signatures have to meet before the transaction
-- can be sent, and that somewhere is the row where the two were already meeting: the
-- confirmation session from migration 0005.
--
-- The server builds the transaction once, both sides sign that exact one, and the server
-- adds the fee payer's signature and sends it. Nothing here is a secret: a signature is
-- only good for the one message it signs, and the server checks that the message is
-- byte for byte the one it built (apps/web/lib/solana/ticket.ts).

alter table public.confirm_sessions
  -- The unsigned transaction both sides are signing, base64, and the HMAC proving our
  -- server built it. Rebuilt if it sits unsigned long enough for its blockhash to go stale.
  add column if not exists release_tx        text,
  add column if not exists release_ticket    text,
  add column if not exists release_built_at  timestamptz,

  -- One slot per side. Base64 of the 64-byte Ed25519 signature over that message.
  add column if not exists buyer_signature   text,
  add column if not exists seller_signature  text,

  -- Set once the transaction is confirmed on Devnet, so it is never sent twice.
  add column if not exists release_signature text;
