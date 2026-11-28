// Two-sided confirmation (docs/decisions/0006-two-sided-confirmation.md), as pure functions.
//
// Buyer and seller each hold their own button down. The deal closes only when their presses
// overlap for HOLD_MS without a break. Who started first does not matter: one side can have
// been holding for ten minutes and nothing happens until the other one joins, and the clock
// only ever counts the part they share.
//
// Our server is the only clock. It stamps every report the moment it arrives, so a phone
// cannot claim a longer hold than it had. Clients only say "I am pressing" / "I let go".
// Nothing here does I/O, so the rule can be tested on its own (./hold.test.ts).

/** How long both sides must overlap. */
export const HOLD_MS = 3000;

/**
 * Silence longer than this counts as letting go. It covers the cases where no "I let go"
 * ever arrives: locked screen, closed tab, phone out of signal. Clients report every
 * TICK_ACTIVE_MS while holding, so this leaves room for a few lost reports.
 */
export const STALE_MS = 600;

export type Role = 'buyer' | 'seller';
export type HoldStatus = 'idle' | 'holding' | 'confirmed';

/** One side of the deal. `pressedAt` is when its current press began, `seenAt` its last report. */
export type Side = { pressedAt: number | null; seenAt: number | null };

export type HoldState = {
  buyer: Side;
  seller: Side;
  status: HoldStatus;
  confirmedAt: number | null;
};

export type HoldEvent = { role: Role; pressed: boolean };

/** What the browser needs to draw the button. Times are milliseconds since the epoch. */
export type HoldView = {
  status: HoldStatus;
  role: Role;
  me: { holding: boolean };
  peer: { holding: boolean };
  /** When the shared press began, or null if they are not pressing together right now. */
  overlapStartedAt: number | null;
  confirmedAt: number | null;
  holdMs: number;
  /** The server's clock, so the browser can correct its own and animate without asking. */
  serverNow: number;
};

export function emptyState(): HoldState {
  return { buyer: { pressedAt: null, seenAt: null }, seller: { pressedAt: null, seenAt: null }, status: 'idle', confirmedAt: null };
}

export const otherRole = (role: Role): Role => (role === 'buyer' ? 'seller' : 'buyer');

/** A side is holding only if it pressed and we heard from it recently enough. */
export function isHolding(side: Side, now: number): boolean {
  return side.pressedAt !== null && side.seenAt !== null && now - side.seenAt <= STALE_MS;
}

/** When the current shared press began, or null if the two are not pressing at the same time. */
export function overlapStartedAt(state: HoldState, now: number): number | null {
  if (!isHolding(state.buyer, now) || !isHolding(state.seller, now)) return null;
  return Math.max(state.buyer.pressedAt ?? 0, state.seller.pressedAt ?? 0);
}

/**
 * Applies one report. `now` is the server's clock at the moment the report arrived.
 * Letting go clears `pressedAt`, so pressing again always restarts the count from zero.
 */
export function tick(state: HoldState, event: HoldEvent, now: number): HoldState {
  // Confirmed is the end of the road: the money moves next, and it moves once.
  if (state.status === 'confirmed') return state;

  const mine = state[event.role];
  // A press that follows a long silence is a new press, not the old one still going.
  // Without this, a phone that lost signal mid-hold would come back claiming the whole gap.
  const lost = mine.seenAt === null || now - mine.seenAt > STALE_MS;
  const pressedAt = !event.pressed ? null : mine.pressedAt === null || lost ? now : mine.pressedAt;
  const reported: Side = { pressedAt, seenAt: now };

  // The other side: if it went quiet, treat it as having let go.
  const settled = (side: Side): Side => (isHolding(side, now) ? side : { ...side, pressedAt: null });

  const next: HoldState = {
    ...state,
    buyer: event.role === 'buyer' ? reported : settled(state.buyer),
    seller: event.role === 'seller' ? reported : settled(state.seller),
  };

  const startedAt = overlapStartedAt(next, now);
  if (startedAt === null) return { ...next, status: 'idle' };

  // Both sides must have reported *past* the mark. My own three seconds are not enough: the
  // other one has to have said "still pressing" at or after it, or a release already on its
  // way to us would arrive too late to stop the money.
  const mark = startedAt + HOLD_MS;
  const reached = now >= mark && (next.buyer.seenAt ?? 0) >= mark && (next.seller.seenAt ?? 0) >= mark;
  return reached ? { ...next, status: 'confirmed', confirmedAt: now } : { ...next, status: 'holding' };
}

export function viewFor(state: HoldState, role: Role, now: number): HoldView {
  return {
    status: state.status,
    role,
    me: { holding: isHolding(state[role], now) },
    peer: { holding: isHolding(state[otherRole(role)], now) },
    overlapStartedAt: overlapStartedAt(state, now),
    confirmedAt: state.confirmedAt,
    holdMs: HOLD_MS,
    serverNow: now,
  };
}
