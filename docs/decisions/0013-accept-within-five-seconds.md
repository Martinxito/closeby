# 0013: Each side taps "Aceptar"; the other has five seconds

- **Status:** Superseded by [0014](0014-accept-then-confirm.md), 29 Nov 2026.
- **Replaces the gesture of:** [0006](0006-two-sided-confirmation.md) and [0008](0008-every-deal-closes-together.md) (holding the button at the same time for three seconds). Everything else in 0008, [0009](0009-release-takes-both-signatures.md) and [0010](0010-the-hold-is-the-delivery.md) stands: both sides must agree, the server refuses to release without it (`HandshakeMissing`), and both wallets sign the one transaction that pays the seller.

## Context

Testing in production on 29 Nov, the two-handed hold never closed a deal: both phones have to be on the page, screen on, pressing at the same moment for three seconds, and a hidden tab or a locked screen counts as letting go. The buyer's page stopped reporting almost two minutes before the seller's, so the server never saw them together. In a street meeting, or in a demo with two browser tabs, that is too fragile.

## Decision

1. **Each side taps "Aceptar" once.** No holding.
2. **When one accepts, the other sees "El vendedor aceptó. Acepta antes de que termine la cuenta."** (or "comprador") with a **five-second countdown**, and the phone buzzes.
3. **The deal closes when the second side accepts inside the window.** The server allows 750 ms after zero (`GRACE_MS`) so a tap on "1" that is still in transit counts; the screen never shows it.
4. **If the countdown runs out, the first acceptance is dropped** ("Se acabó el tiempo. Vuelvan a aceptar.") and either side can start again. One tap never closes anything.
5. The server is still the only clock: it stamps each acceptance on arrival (`lib/confirm/hold.ts`). Phones send "I accept" once and heartbeats otherwise; a heartbeat never accepts or withdraws.
6. Same storage (`confirm_sessions`, `pressed_at` now means "accepted at"), same route (`/api/deals/[dealId]/confirm-hold`), same release. No migration and no program change.

## Consequences

- Works with the page in the background on one side: only the moment of accepting needs the screen on, and the five seconds give the other person time to look.
- Still needs both people: neither can close alone, and the chain still takes both signatures (0009).
- It is less of a shared ritual than holding together, which was the point of 0006. We accept that for reliability.
