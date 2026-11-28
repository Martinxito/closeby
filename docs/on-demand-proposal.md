# Proposal: digital assets made to order

**Status:** proposal, 28 Nov 2026. **Program owner if approved:** Alex, with Aaron.
**Decided by:** Alex (flow). **Builds on:** [flows/digital-sale.md](flows/digital-sale.md) and
[decisions/0004](decisions/0006-two-sided-confirmation.md).

## What it adds

Closeby sells finished files today. It should also sell **work made to order**: a beat, a
drawing, a report that does not exist when the deal starts. The seller publishes, the buyer
pays, and the seller works knowing the money is already held.

## The flow

1. The seller publishes without a file. The order is created and the asset is still empty.
2. The buyer pays. The money sits in the vault. The seller starts working knowing it exists.
3. The seller uploads the finished asset. Closeby derives the preview **from the original**
   and the seller commits the original's hash on chain.
4. The buyer sees that derived preview. It is proof the work exists and matches what was
   asked, and it cannot be downloaded.
5. Both sides hold the button together ([0006](decisions/0006-two-sided-confirmation.md)) and
   the buyer signs the release.

**Why the preview carries the trust.** It can only be produced from the original, on our
server. The buyer is not taking the seller's word that the work is done: they are looking at
something that could not exist unless it were. That is what lets the confirmation button
unlock before the file changes hands.

## Program changes

The deadline machinery already in the program covers both ways this can go wrong, so the
change is small. **Two edits, no new account fields, no migration.**

| # | Change | Rule |
| --- | --- | --- |
| 1 | `create_order` accepts `content_hash == [0u8; 32]` for `OrderKind::Digital` | A zero hash *is* the marker for "not delivered yet". No new `OrderKind` variant |
| 2 | New `attach_content(content_hash)` | Signer: recorded seller. Status `Funded`. `order.content_hash` is zeros. New hash is not zeros. Sets it |

And one guard: `open_delivery` and `confirm_handover` must reject an order whose
`content_hash` is still zeros. Nothing can be unlocked or paid for before it exists.

Everything downstream stays exactly as it is:

- **Seller never delivers:** the order is still `Funded` when the claim window closes, so the
  existing `refund_after_deadline` returns the money to the buyer. Same instruction, same
  rule. Only the configured window needs to be long enough for real work.
- **Buyer ghosts after delivery:** unchanged. The buyer unlocks (`open_delivery`), and silence
  past the review window pays the seller through `release_after_deadline`. Unlocking is safe
  here because the buyer already saw the derived preview before doing it.

## Required failing tests

- `attach_content` signed by the buyer, or by a stranger.
- `attach_content` twice, or with an all-zero hash.
- `attach_content` on an order that already carried a hash from `create_order`.
- `attach_content` on a `Created`, `Delivered`, `Released` or `Refunded` order.
- `open_delivery` and `confirm_handover` while `content_hash` is zeros.
- Every existing digital test still passes untouched.

## What it costs in the web

1. `/vender`: the readiness switch is built (`app/vender/asset-readiness.tsx`); its "A pedido"
   side needs to publish without a file once change 1 lands.
2. `/vender/[dealId]`: a screen for the seller to upload the finished asset when the order is
   `Funded` and the hash is still zeros, which then calls `attach_content`.
3. **Preview derivation on the server.** The load-bearing piece. Today the seller uploads a
   preview by hand and the server only checks it is not the original
   (`app/vender/actions.ts`). For this flow the preview must be *derived*, or the buyer's
   proof is worth nothing. Needs an image library (`sharp` is not installed yet); images
   first, audio and PDF after.
4. `/deals/[dealId]`: show the derived preview and keep the confirm button closed until the
   hash is attached.

## Out of scope

Revisions and rejected drafts. If the buyer does not like the work, today's answer is the
same as for any digital sale: they do not confirm, and the deadline decides. A revision loop
needs its own product rules first.
