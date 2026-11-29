# 0014: One side accepts, the other confirms, with no countdown

- **Status:** Accepted, 29 Nov 2026.
- **Replaces the gesture of:** [0013](0013-accept-within-five-seconds.md) (five-second window). Unchanged: both must agree, the server refuses to release without it (`HandshakeMissing`), and both wallets sign the one transaction that pays the seller ([0009](0009-release-takes-both-signatures.md)).

## Context

With the five-second window both sides did accept in production (sessions reached `confirmed`), but digital deals still did not close: **only one phone signed the payment**. The release transaction carries a recent blockhash, so the server rebuilds it after 45 s; the phone that signed first only waited 30 s for the other and then stopped. When the second phone arrived later, it rebuilt the transaction, the first signature no longer applied, and nobody signed again. The two test deals ended refunded.

## Decision

1. **One side taps "Aceptar", the other taps "Confirmar"**, whenever they are ready. No countdown. An acceptance only lapses after a day, to clear deals nobody came back to; the order's own deadlines still refund the buyer.
2. **The phone that signed first keeps watching** while the page is open (`lib/confirm/sign-release.ts`), and **signs again** whenever its signature is missing because the transaction was rebuilt. It stops when the deal is closed or moved on, or when the page is left.
3. **The page keeps checking the deal in the background**, so a phone left on another app still learns that the other side confirmed and signs its half.
4. Screen texts say "uno toca Aceptar y el otro confirma", and the seller page no longer says the seller is paid on a timer (removed in 0009).

## Consequences

- Both pages must still be open until the payment goes through (a few seconds after the second tap), because both wallets sign. The screen says so: "deja esta página abierta hasta que termine".
- Digital orders still have to be closed within the claim window set in the program's config (600 s on Devnet), or the buyer is refunded.
