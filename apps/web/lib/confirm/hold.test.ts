import { describe, expect, it } from 'vitest';
import { HOLD_MS, STALE_MS, emptyState, overlapStartedAt, tick, viewFor, type HoldState, type Role } from './hold';

const T0 = 1_700_000_000_000;
const STEP = 150; // what the browser uses while something is happening

type Pressing = { buyer: boolean; seller: boolean };

/** Both phones report every `step` ms, the way the real client does. */
function run(state: HoldState, pressing: Pressing, from: number, to: number, step = STEP): HoldState {
  let next = state;
  for (let t = from; t <= to; t += step) {
    next = tick(next, { role: 'buyer', pressed: pressing.buyer }, t);
    next = tick(next, { role: 'seller', pressed: pressing.seller }, t);
  }
  return next;
}

const both = { buyer: true, seller: true };

describe('the overlap is what counts', () => {
  it('closes the deal when both hold for three seconds', () => {
    const state = run(emptyState(), both, T0, T0 + HOLD_MS);
    expect(state.status).toBe('confirmed');
    expect(state.confirmedAt).toBe(T0 + HOLD_MS);
  });

  it('never closes it while only one side holds, however long', () => {
    const tenMinutes = run(emptyState(), { buyer: true, seller: false }, T0, T0 + 600_000, 500);
    expect(tenMinutes.status).toBe('idle');
    expect(overlapStartedAt(tenMinutes, T0 + 600_000)).toBeNull();
  });

  it('counts only the shared part: ten minutes alone buy nothing', () => {
    const alone = run(emptyState(), { buyer: false, seller: true }, T0, T0 + 600_000, 500);
    const joined = T0 + 600_000 + STEP;

    // The buyer joins. Two seconds in it is still not enough, even though the seller has
    // been pressing for ten minutes.
    const early = run(alone, both, joined, joined + 2000);
    expect(early.status).toBe('holding');
    expect(overlapStartedAt(early, joined + 2000)).toBe(joined);

    const done = run(early, both, joined + 2000 + STEP, joined + HOLD_MS + STEP);
    expect(done.status).toBe('confirmed');
    expect(done.confirmedAt).toBeGreaterThanOrEqual(joined + HOLD_MS);
  });

  it('starts over when one side lets go after one second', () => {
    const together = run(emptyState(), both, T0, T0 + 1000);
    const released = tick(together, { role: 'buyer', pressed: false }, T0 + 1000 + STEP);
    expect(released.status).toBe('idle');
    expect(overlapStartedAt(released, T0 + 1000 + STEP)).toBeNull();

    // Pressing again restarts the clock: the second already spent does not carry over.
    const again = T0 + 2000;
    const resumed = run(released, both, again, again + HOLD_MS - STEP);
    expect(resumed.status).toBe('holding');
    expect(overlapStartedAt(resumed, again + HOLD_MS - STEP)).toBe(again);

    const done = run(resumed, both, again + HOLD_MS, again + HOLD_MS);
    expect(done.status).toBe('confirmed');
    expect(done.confirmedAt).toBe(again + HOLD_MS);
  });
});

describe('a phone that goes quiet counts as letting go', () => {
  it('drops the overlap when one side stops reporting, with no "I let go"', () => {
    const together = run(emptyState(), both, T0, T0 + 1000);
    // The seller's screen locks: no more reports from them, ever. The buyer keeps holding.
    const alone = run(together, { buyer: true, seller: false }, T0 + 1000 + STEP, T0 + 1000 + STEP);
    const afterSilence = T0 + 1000 + STEP + STALE_MS + 1;

    expect(overlapStartedAt(together, afterSilence)).toBeNull();
    const kept = run(alone, { buyer: true, seller: false }, afterSilence, afterSilence + 10_000);
    expect(kept.status).toBe('idle');
  });

  it('restarts that side instead of crediting the silence', () => {
    const together = run(emptyState(), both, T0, T0 + 1000);
    const back = T0 + 1000 + 2 * STALE_MS; // the seller returns after being gone

    // Two seconds of silence must not count towards the three.
    const resumed = run(together, both, back, back + 2000);
    expect(resumed.status).toBe('holding');
    expect(overlapStartedAt(resumed, back + 2000)).toBe(back);
  });
});

describe('the mark has to be confirmed by both', () => {
  it('waits for the other side to report past three seconds', () => {
    // The seller's last report is 100 ms old: they are holding, but they have not yet said
    // so past the mark. A release could be in flight.
    const state: HoldState = {
      buyer: { pressedAt: T0, seenAt: T0 + HOLD_MS - STEP },
      seller: { pressedAt: T0, seenAt: T0 + HOLD_MS - 100 },
      status: 'holding',
      confirmedAt: null,
    };

    const mine = tick(state, { role: 'buyer', pressed: true }, T0 + HOLD_MS);
    expect(mine.status).toBe('holding');

    const theirs = tick(mine, { role: 'seller', pressed: true }, T0 + HOLD_MS);
    expect(theirs.status).toBe('confirmed');
  });

  it('does not close the deal if the other side lets go just before the mark', () => {
    const almost = run(emptyState(), both, T0, T0 + HOLD_MS - STEP);
    const released = tick(almost, { role: 'seller', pressed: false }, T0 + HOLD_MS - 50);
    const after = tick(released, { role: 'buyer', pressed: true }, T0 + HOLD_MS + 500);
    expect(after.status).toBe('idle');
  });
});

describe('confirmed is the end', () => {
  it('ignores anything that arrives afterwards', () => {
    const done = run(emptyState(), both, T0, T0 + HOLD_MS);
    expect(done.status).toBe('confirmed');

    const later = tick(done, { role: 'buyer', pressed: false }, T0 + HOLD_MS + 1000);
    expect(later).toBe(done);
    expect(later.confirmedAt).toBe(T0 + HOLD_MS);
  });
});

// The unit tests above hand the server perfectly ordered reports. Two phones on mobile data
// do not. This drives the same rule through a wire: reports take time to arrive, each side
// has its own delay, and a "let go" can overtake a "still pressing" that left before it.
describe('over a slow, uneven connection', () => {
  type Press = [start: number, end: number];

  /**
   * `lostRelease` holds the "I let go" back for that many extra ms, the worst case for us:
   * the finger is gone but the last "still pressing" is still travelling.
   */
  function overWire(
    presses: Record<Role, Press[]>,
    delay: Record<Role, number>,
    { step = STEP, lostRelease = 0 }: { step?: number; lostRelease?: number } = {},
  ): HoldState {
    const sent: Array<{ at: number; role: Role; pressed: boolean; order: number }> = [];
    let order = 0;
    for (const role of ['buyer', 'seller'] as Role[]) {
      for (const [start, end] of presses[role]) {
        for (let t = start; t <= end; t += step) sent.push({ at: t + delay[role], role, pressed: true, order: order++ });
        // Letting go leaves the moment the finger does.
        sent.push({ at: end + delay[role] + lostRelease, role, pressed: false, order: order++ });
      }
    }
    // Arrival order is what the server sees; ties keep the order they were sent in.
    sent.sort((a, b) => a.at - b.at || a.order - b.order);

    let state = emptyState();
    for (const message of sent) state = tick(state, { role: message.role, pressed: message.pressed }, T0 + message.at);
    return state;
  }

  const slow = { buyer: 30, seller: 220 }; // one phone on wifi, the other on bad mobile data

  it('still closes when both really held for three seconds', () => {
    const state = overWire({ buyer: [[0, 4000]], seller: [[0, 4000]] }, slow);
    expect(state.status).toBe('confirmed');
  });

  it('refuses to close when a side let go at 2.9 s, however the reports land', () => {
    // The seller's last "still pressing" is already in the air when they let go. Arriving
    // late must not be worth more than the finger that left.
    const state = overWire({ buyer: [[0, 6000]], seller: [[0, 2900]] }, slow);
    expect(state.status).not.toBe('confirmed');
    expect(state.confirmedAt).toBeNull();
  });

  it('refuses to close when the "I let go" is stuck and the old reports arrive after the mark', () => {
    // The nastiest ordering: the seller lifted their finger at 2.9 s but their release is
    // delayed past the three-second mark, so for a moment the server's last word from them
    // still says "pressing". Nothing from them was sent after their own three seconds, and
    // that is what has to decide it.
    const state = overWire({ buyer: [[0, 6000]], seller: [[0, 2900]] }, slow, { lostRelease: 2000 });
    expect(state.status).not.toBe('confirmed');
    expect(state.confirmedAt).toBeNull();
  });

  it('refuses to close when a side let go after one second', () => {
    const state = overWire({ buyer: [[0, 6000]], seller: [[0, 1000]] }, slow);
    expect(state.status).not.toBe('confirmed');
  });

  it('closes on the retry, counting only from the second press', () => {
    const state = overWire({ buyer: [[0, 9000]], seller: [[0, 1000], [2000, 5200]] }, slow);
    expect(state.status).toBe('confirmed');
    // 2000 is when the seller pressed again; anything earlier would mean the first second
    // was credited to the retry.
    expect(state.confirmedAt).toBeGreaterThanOrEqual(T0 + 2000 + HOLD_MS);
  });
});

describe('what each side is told', () => {
  it('reports the other side as holding without naming them', () => {
    const only = run(emptyState(), { buyer: false, seller: true }, T0, T0 + 500);
    const view = viewFor(only, 'buyer', T0 + 500);
    expect(view).toMatchObject({ role: 'buyer', me: { holding: false }, peer: { holding: true }, overlapStartedAt: null, holdMs: HOLD_MS });
  });

  it('hands over the shared start so the browser can animate on its own', () => {
    const together = run(emptyState(), both, T0, T0 + 900);
    for (const role of ['buyer', 'seller'] as Role[]) {
      expect(viewFor(together, role, T0 + 900).overlapStartedAt).toBe(T0);
    }
  });
});
