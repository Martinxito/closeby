// Two-sided confirmation (docs/decisions/0013-accept-within-five-seconds.md), as pure functions.
//
// Buyer and seller each tap "Aceptar". The deal closes when the second one accepts within
// ACCEPT_WINDOW_MS of the first. If the window runs out, the first acceptance is dropped and
// they start over. Neither has to press at the same time as the other, and nobody can be
// rushed into closing alone: one tap never closes anything.
//
// Our server is the only clock. It stamps every report the moment it arrives, so a phone
// cannot claim it accepted earlier than it did. Clients only say "I accept" (pressed: true)
// or send a heartbeat (pressed: false). Nothing here does I/O (./hold.test.ts).

/** How long the other side has to accept once the first one did. What the countdown shows. */
export const ACCEPT_WINDOW_MS = 5000;

/**
 * Extra time the server allows after the countdown reaches zero, so a tap made on "1" that
 * is still on its way over a slow connection is not lost. The screen never shows it.
 */
export const GRACE_MS = 750;

export type Role = 'buyer' | 'seller';
/** `holding` means one side accepted and the window for the other is open. */
export type HoldStatus = 'idle' | 'holding' | 'confirmed';

/** One side of the deal. `pressedAt` is when it accepted (null if not), `seenAt` its last report. */
export type Side = { pressedAt: number | null; seenAt: number | null };

export type HoldState = {
  buyer: Side;
  seller: Side;
  status: HoldStatus;
  confirmedAt: number | null;
};

/** `pressed: true` is "I accept". `pressed: false` is a heartbeat: it never withdraws an acceptance. */
export type HoldEvent = { role: Role; pressed: boolean };

/** What the browser needs to draw the button. Times are milliseconds since the epoch. */
export type HoldView = {
  status: HoldStatus;
  role: Role;
  /** `holding` = this side has accepted and is waiting for the other. */
  me: { holding: boolean };
  peer: { holding: boolean };
  /** When the window for the second acceptance closes (as shown on screen), or null. */
  windowEndsAt: number | null;
  confirmedAt: number | null;
  windowMs: number;
  /** The server's clock, so the browser can correct its own and count down without asking. */
  serverNow: number;
};

export function emptyState(): HoldState {
  return { buyer: { pressedAt: null, seenAt: null }, seller: { pressedAt: null, seenAt: null }, status: 'idle', confirmedAt: null };
}

export const otherRole = (role: Role): Role => (role === 'buyer' ? 'seller' : 'buyer');

/** When the first of the two accepted, or null if neither has. */
export function firstAcceptedAt(state: HoldState): number | null {
  const times = [state.buyer.pressedAt, state.seller.pressedAt].filter((t): t is number => t !== null);
  return times.length ? Math.min(...times) : null;
}

/** True when an acceptance is waiting and its window (plus grace) has run out. */
function expired(state: HoldState, now: number): boolean {
  const first = firstAcceptedAt(state);
  return first !== null && now > first + ACCEPT_WINDOW_MS + GRACE_MS;
}

/** Applies one report. `now` is the server's clock at the moment the report arrived. */
export function tick(state: HoldState, event: HoldEvent, now: number): HoldState {
  // Confirmed is the end of the road: the money moves next, and it moves once.
  if (state.status === 'confirmed') return state;

  // A window that ran out drops the waiting acceptance, so the next tap starts a new one.
  const base: HoldState = expired(state, now)
    ? { ...state, buyer: { ...state.buyer, pressedAt: null }, seller: { ...state.seller, pressedAt: null }, status: 'idle' }
    : state;

  const mine = base[event.role];
  const reported: Side = { pressedAt: event.pressed && mine.pressedAt === null ? now : mine.pressedAt, seenAt: now };
  const next: HoldState = { ...base, [event.role]: reported };

  if (next.buyer.pressedAt !== null && next.seller.pressedAt !== null) {
    return { ...next, status: 'confirmed', confirmedAt: now };
  }
  return { ...next, status: firstAcceptedAt(next) === null ? 'idle' : 'holding' };
}

/**
 * Which answer a phone should believe when several are in the air at once.
 *
 * Reports leave every TICK_ACTIVE_MS without waiting for the previous answer, so on a link
 * slower than that gap, three or four are in flight together and they can land out of order.
 * Keep an answer only if it is newer than the newest one already applied.
 *
 * The tempting rule — keep only the answer to the most recent report — reads the same and is
 * wrong: when a round trip is slower than the gap between reports, every answer is already
 * superseded by the time it lands, so the phone applies none of them and never finds out the
 * other side accepted. That is the bug this function exists to prevent.
 */
export function shouldApplyReply(id: number, lastApplied: number): boolean {
  return id > lastApplied;
}

export function viewFor(state: HoldState, role: Role, now: number): HoldView {
  const confirmed = state.status === 'confirmed';
  // An acceptance whose window ran out is gone, even if no report has cleared it yet.
  const live = !confirmed && !expired(state, now);
  const first = live ? firstAcceptedAt(state) : null;
  return {
    status: confirmed ? 'confirmed' : first === null ? 'idle' : 'holding',
    role,
    me: { holding: confirmed || (live && state[role].pressedAt !== null) },
    peer: { holding: confirmed || (live && state[otherRole(role)].pressedAt !== null) },
    windowEndsAt: first === null ? null : first + ACCEPT_WINDOW_MS,
    confirmedAt: state.confirmedAt,
    windowMs: ACCEPT_WINDOW_MS,
    serverNow: now,
  };
}
