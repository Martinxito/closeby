# 0006: In-person deals close with a two-handed hold

- **Status:** Superseded by [0008](0008-every-deal-closes-together.md), 28 Nov 2026. The gesture and its rules below still stand; what changed is that the flag is gone, digital sales use it too, and the server enforces it.
- **Gesture replaced by [0013](0013-accept-within-five-seconds.md)** (29 Nov): each side taps "Aceptar" and the other has five seconds, instead of holding together.
- **Decided by:** Alex.
- **Supersedes, for in-person deals only:** [product.md](../product.md) rule 4 and [0003](0003-invisible-wallet.md) point 3, both of which say confirmation is a single tap by the buyer. Digital sales keep the single button.

## Context

At an in-person meeting the buyer taps "Recibí el producto" and the seller is paid instantly.
The tap is one-sided and it is final, which puts the whole moment on one person: a buyer can
tap while the seller is still digging the item out of a bag, or be pressed into tapping before
they have really looked at what they are getting.

The two are standing in front of each other. That is a fact the single button does not use.

## Decision

1. **Both sides hold a button, and the deal closes only if their presses overlap for three
   continuous seconds.** Letting go at any point puts the count back to zero for both.
2. **Only the overlap counts.** Who started first does not matter: a side can be holding for
   ten minutes and nothing happens until the other one joins. There is no reward for pressing
   early, so neither person can set a trap for the other.
3. **Our server owns the clock.** It stamps each report as it arrives; phones only say "I am
   pressing" or "I let go". Silence longer than 600 ms counts as letting go, so a locked
   screen or a dropped connection cancels instead of continuing.
4. **The buyer still signs the release.** The program accepts no other signature.

## Why

- Three seconds of a shared gesture is long enough that neither person does it by accident,
  and short enough that it does not feel like a chore in the street.
- Rule 2 is what makes it fair. If elapsed time carried over, whoever pressed first would be
  able to close the deal the instant the other touched their screen.
- Rule 3 keeps it honest without trusting either phone, and the failure mode of a bad
  connection is "nothing happens", not "money moves". Because every report is stamped on
  arrival and closing needs a report from *each* side sent past the three-second mark, a side
  can only be counted if its own clock registered three full seconds of pressing. Lag never
  fills the gap, however uneven the two connections are, and a "let go" that arrives late or
  never still cancels. `hold.test.ts` drives that case over a simulated wire with one phone
  on wifi and the other on bad mobile data.

## Consequences

- **This is a ritual, not a guarantee.** `confirm_handover` is a buyer-only instruction, so
  the seller's hold is a condition *our server* checks, not one the chain can see. A buyer who
  skips the UI and calls the program directly still releases the money on their own. Making it
  a real two-signature release means changing the program, and we did not do that.
- The screen needs both people's state at once, so the two phones report several times a
  second to `POST /api/deals/[dealId]/confirm-hold`. That is the whole transport: the same
  request writes and reads. State lives in `confirm_sessions`
  ([migration 0006](../../supabase/migrations/0006_confirm_sessions.sql)), reached only from
  the server, like everything else ([0001](0001-supabase-server-only.md)).
- The rule itself is a pure function with its own tests (`apps/web/lib/confirm/hold.ts`,
  `hold.test.ts`), separate from the storage, the same way `lib/escrow/rules.ts` is.
- The gesture is a hold, which not everyone can perform comfortably. The button also responds
  to holding the space bar or Enter, and the single-button path is still there when the flag
  is off.
- "Confirmation is one button" still holds for digital sales, where the two people are not in
  the same place and a shared gesture would be impossible rather than reassuring.
