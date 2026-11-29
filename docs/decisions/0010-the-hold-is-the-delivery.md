# 0010: The hold is the handover — a digital file is unlocked and paid for together

- **Status:** Accepted, 28 Nov 2026. 51 program tests and 123 web tests pass. **No program change and no redeploy:** the instructions are the ones already on Devnet, sent together instead of apart.
- **Decided by:** Alex, on seeing the download button appear before either person had touched their button.
- **Supersedes:** the "unlocking is the point of no return" rule in [0009](0009-release-takes-both-signatures.md) and in [flows/digital-sale.md](../flows/digital-sale.md), and rule 4's last sentence in [product.md](../product.md).
- **Closes:** the hole [0009](0009-release-takes-both-signatures.md) opened on purpose. See *Consequences*.

## Context

The digital flow had four buyer-facing steps: pay, unlock, download, close. Unlocking
(`open_delivery`) was its own button, and the download link appeared the moment it landed.
The two-handed hold came afterwards, to pay the seller.

So the screen offered the file before anybody had held anything. Which is the wrong way
round twice over:

1. **For the seller.** The buyer got the file and still owed the close. Since
   [0009](0009-release-takes-both-signatures.md) removed `release_after_deadline`, nothing
   paid the seller on a timer any more — so a buyer could download and walk away, and the
   money sat in the vault for good. That is the hole 0009 wrote down and accepted.
2. **For the gesture.** The hold is supposed to *be* the handover, the digital echo of two
   people standing in front of each other. It cannot be, if the thing being handed over
   already changed hands two screens ago.

## Decision

1. **Closing a digital deal unlocks the file and pays the seller in one transaction.**
   `open_delivery` and `confirm_handover` go out together, in that order, signed by both
   people. A transaction lands whole or not at all, so there is no instant where the file is
   unlocked and the seller unpaid — not even a failed one.
2. **There is no "Desbloquear" button.** Unlocking is half of closing, and the halves are not
   separable. `availableActions` no longer offers `open_delivery` on its own.
3. **The download appears only at `Released`.** Having paid is not enough: a `Funded` order
   can still be refunded, so while a refund is possible the file stays where it is.
4. **The hold is offered from `Funded`**, as soon as the money is in, rather than from
   `Delivered`.
5. Refunds are untouched. The buyer can cancel right up to the moment of the hold, and an
   order nobody closes is refunded to the buyer when the claim window ends.

## Why

- It restores the promise at the top of [product.md](../product.md): **money is never
  stuck.** A digital deal now only ever ends paid or refunded.
- It makes the buyer's protection honest. Before, the buyer judged the file *after*
  committing. Now they judge it before, from the generated preview and the AI note
  ([0007](0007-generated-previews.md), [0004](0004-ai-file-check.md)), and the hold is the
  moment they accept. That is the same bargain as the in-person flow, where nobody inspects
  the item after paying either.
- One gesture, one outcome. Two buttons that each half-closed the deal were two chances to
  leave it half-closed.

### What it costs

The buyer releases the money without having opened the file. If the preview was honest and
the file is not, there is no refund — disputes are out of scope for this version
([product.md](../product.md)).

That cost was there before, just moved: unlocking was already irreversible and already came
before any look at the file. What changes is who carries the risk when someone walks away
mid-deal, and it now lands on neither — the deal simply does not close.

## Consequences

- **The hole in [0009](0009-release-takes-both-signatures.md) is closed for digital deals.**
  A digital order can no longer *reach* the state where only `confirm_handover` can move the
  money and nobody will sign it: `Delivered` exists only inside the closing transaction.
  Silence now means the claim window ends and the buyer is refunded. 0009's decision stands
  unchanged — both signatures, no timer that pays the seller — only its unreachable failure
  mode goes away.
- **`Delivered` orders from before this still work.** They are still offered the hold, and
  closing them is only the payment. They do **not** download until closed: that is deliberate,
  and the one case where someone sees a file they could already download yesterday go quiet
  until they close the deal.
- **No program change.** Both instructions were already deployed and already took these
  signers. `solana/tests/escrow_client.ts` now proves the pair goes through in one
  transaction, and that it is refused on the buyer's signature alone.
- `lib/escrow/close.ts` is the only place that says what closing is made of; chain mode turns
  it into instructions and the mock applies it step by step, so the two cannot drift.
- The claim window (`digitalClaimSecs`) now bounds the whole deal, not just the unlock. If the
  two hold their buttons after it expires, the transaction fails with `ClaimWindowClosed` and
  the buyer is refunded instead. The screen stops offering the hold at that point.
- `digitalReviewSecs` and the `releaseDeadline` it sets are now vestigial for digital orders:
  the review window is set during a state that no longer outlives its own transaction.
