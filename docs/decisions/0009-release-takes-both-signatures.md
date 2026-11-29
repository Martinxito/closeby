# 0009: Paying the seller takes both signatures, on-chain

- **Status:** Accepted and **live on Devnet**, 28 Nov 2026. 49 tests pass, and the on-chain binary's SHA-256 matches the build that passed them (upgrade `3iTKRVe…`, slot 527390178; see [program-plan.md](../program-plan.md#deployment-record)).
- **Decided by:** Alex.
- **Builds on:** [0008](0008-every-deal-closes-together.md), which made the two-handed hold the way a deal closes, enforced by our server.
- **Amends:** [escrow-changes.md](../escrow-changes.md), the agreement with the program owners. Breaking change: needs Aaron.

## Context

[0008](0008-every-deal-closes-together.md) made both sides hold their button, and our server
refuse to release without it. But the program still took one signature, the buyer's. So the
guarantee was: *our Next.js server believes both of you agreed*. Anyone calling the program
directly skipped it entirely.

For a product whose whole claim is that nobody has to trust a middleman, having the
middleman be the one who checks the agreement is the wrong shape. If the deal is closed by
two people, the chain should be what says so.

## Decision

1. **`confirm_handover` takes two signatures**, the buyer's and the seller's, on one
   transaction. Neither side can close the deal alone, and no server stands between them.
2. **`release_after_deadline` is removed.** Nothing pays the seller on a timer any more.
3. The server builds that transaction once; both phones sign that exact one; the server adds
   the fee payer's signature and sends it. The three-second hold is when that happens.
4. Refunds are untouched. Before the file is unlocked the buyer can still cancel, and an
   unclaimed order is still refunded after the claim window.

## Why

- Rule 1 turns the gesture into something the chain checks. The agreement stops being a
  claim our server makes and becomes a fact anyone can verify from the transaction.
- Rule 3 keeps the invisible wallet intact ([0003](0003-invisible-wallet.md)): we still pay
  every fee, neither person needs SOL, and nobody sees a signing pop-up.

### The hole this opens, deliberately

> **Closed by [0010](0010-the-hold-is-the-delivery.md), 28 Nov 2026.** Unlocking and paying
> now happen in one transaction, so a digital order can no longer *reach* the state below:
> `Delivered` exists only inside the closing transaction, and silence refunds the buyer when
> the claim window ends. The decision itself is unchanged — both signatures, no timer that
> pays the seller. What follows is why it was accepted at the time, and still applies to any
> order left `Delivered` by the old flow.

Once a digital order is `Delivered`, `confirm_handover` is the only instruction that can
move its money. **If either side never signs, the vault keeps it. Nobody can get it out.**

The sharp version: a buyer can unlock the file, download it, and simply never sign. They
paid either way, so it costs them nothing, and the seller delivered and is never paid. The
removed deadline existed precisely to close that.

This was put to Alex twice, the second time with that exact scenario spelled out, and
confirmed both times. It is recorded here because a cost taken on purpose and a bug look
identical six months later, and this one is not a bug.

The in-person flow does not have the hole: there, if nobody confirms, the deadline refunds
the **buyer**, so a seller who vanishes costs the buyer nothing.

## Consequences

- **Live.** Devnet runs this program as of slot 527390178, and the bytes up there hash to
  the same SHA-256 as the local build that passed the 49 tests, so what is deployed is what
  was tested. Existing orders are unaffected: `state.rs` did not change, so the `Order`
  account layout is identical and nothing needed migrating on-chain.
- `solana/idl/*` is the output of `anchor build`. (It was hand-edited first, to keep the repo
  compiling before the toolchain existed; the generated file turned out to match it exactly —
  same accounts, same flags, same discriminators — and replaced it.) The `confirm_handover`
  discriminator comes from the instruction name, which did not change, so it stays the same.
- Building on a machine whose Rust comes from the distribution rather than rustup needs two
  extra flags; see [program-plan.md](../program-plan.md).
- Mock mode is unaffected: there are no signatures to collect, so the buyer posts the action
  and the server checks the handshake, as in 0006.
- The two signatures meet in `confirm_sessions`
  ([migration 0009](../../supabase/migrations/0009_release_signatures.sql)). A stored
  signature is not a secret: it is only good for the one message it signs, and every one is
  checked against the message our own server built before it is kept.
- The transaction is rebuilt if it sits unsigned for 45 seconds, because its blockhash goes
  stale. Signatures collected for the old one are dropped with it.
