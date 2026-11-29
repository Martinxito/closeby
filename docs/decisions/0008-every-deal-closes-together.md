# 0008: Every deal closes with the two-handed hold, and the server enforces it

- **Status:** Accepted, 28 Nov 2026.
- **Gesture replaced by [0013](0013-accept-within-five-seconds.md)** (29 Nov): each side taps "Aceptar" and the other has five seconds, instead of holding together.
- **Decided by:** Alex.
- **Supersedes:** [0006](0006-two-sided-confirmation.md), which put the hold behind a flag and only in in-person deals.
- **Supersedes:** [product.md](../product.md) rule 4 ("Confirmation is one button"), now for every kind of deal.
- **Partly overtaken by [0009](0009-release-takes-both-signatures.md):** the program now takes both signatures, so the "what this does not do" section below is out of date — a digital deal can no longer be waited out, because nothing pays the seller on a timer any more.

## Context

[0006](0006-two-sided-confirmation.md) built the hold and kept it behind
`NEXT_PUBLIC_DUAL_CONFIRM` for in-person deals, because the surrounding flow was still
moving. It has settled, and the hold is meant to be how Closeby closes a deal, not a setting.

Two things were still missing for that to be true. The flag, and the fact that nothing
stopped the old one-button release: the hold was a gesture on screen that the server did not
check, so anything that posted `confirm_handover` closed the deal without it.

## Decision

1. **The flag is gone.** The hold is the only way to close a deal on purpose.
2. **Digital sales too.** The moment is once the buyer has unlocked the file (`Delivered`),
   which is when they can finally judge what they bought. In person it stays at `Scheduled`,
   once the meeting is agreed.
3. **The server refuses to release without the handshake**, in both modes:
   `/api/escrow/mock` will not run `confirm_handover`, and `/api/escrow/prepare` will not
   build the transaction, unless `confirm_sessions` says the two held together. The error is
   `HandshakeMissing`.
4. **The deadlines stay exactly as they are.** No program change.

## Why

- Rule 3 is what makes rule 1 true rather than decorative. In chain mode it is a real door:
  we are the fee payer, and the buyer's embedded wallet holds no SOL, so a transaction we
  refuse to build is a transaction that cannot be sent ([decision 0003](0003-invisible-wallet.md)).
- Rule 2 costs a digital buyer nothing they were not already doing — they were pressing a
  button at exactly that point — and it gives the seller a moment in a sale where they
  otherwise just watch.

### What this does not do, stated plainly

In a digital sale the two are not in the same room, and `release_after_deadline` still pays
the seller after the review window. So a seller who never opens the page is paid anyway, a
few minutes later. **In digital, the hold is the deliberate close, not a gate: it can be
waited out.** In person it is a gate, because there is no version of that meeting where the
two are not both present.

We took that knowingly. The alternative is removing the deadline, and then a buyer who
vanishes leaves the seller's money locked forever — which breaks the one promise the escrow
actually makes ([in-person-proposal.md](../in-person-proposal.md): *money is never stuck*),
and would need a program change and a redeploy besides.

The older limit from 0004 is unchanged and still the honest framing: `confirm_handover`
takes the buyer's signature and no one else's, so the seller's hold is a condition **our
server** checks, never the chain.

## Consequences

- Both people have to be on `/deals/[dealId]` at the same time to close a deal on purpose.
  Both screens now say so, to the buyer and to the seller.
- The single "Recibí el activo digital" and "Recibí el producto" buttons are gone from both
  panels. The only way through is the hold.
- `isConfirmable` and `roleFor` live in [`lib/confirm/deal.ts`](../../apps/web/lib/confirm/deal.ts)
  and are shared by the screens and the server on purpose: if they disagreed, one of them
  would be offering a button the other refuses.
- Migration `0005` stops being optional. Without `confirm_sessions`, no deal can be closed.
