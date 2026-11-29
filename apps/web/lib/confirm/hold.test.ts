import { describe, expect, it } from 'vitest';
import { ACCEPT_WINDOW_MS, GRACE_MS, emptyState, firstAcceptedAt, shouldApplyReply, tick, viewFor, type HoldState, type Role } from './hold';

const T0 = 1_700_000_000_000;

const accept = (state: HoldState, role: Role, at: number) => tick(state, { role, pressed: true }, at);
const beat = (state: HoldState, role: Role, at: number) => tick(state, { role, pressed: false }, at);

describe('one side accepts, the other has five seconds', () => {
  it('closes the deal when the second side accepts inside the window', () => {
    const one = accept(emptyState(), 'buyer', T0);
    expect(one.status).toBe('holding');

    const two = accept(one, 'seller', T0 + 3000);
    expect(two.status).toBe('confirmed');
    expect(two.confirmedAt).toBe(T0 + 3000);
  });

  it('works the same whoever accepts first', () => {
    const state = accept(accept(emptyState(), 'seller', T0), 'buyer', T0 + 100);
    expect(state.status).toBe('confirmed');
  });

  it('never closes with a single acceptance, however many taps', () => {
    let state = emptyState();
    for (let t = T0; t < T0 + ACCEPT_WINDOW_MS; t += 200) state = accept(state, 'buyer', t);
    expect(state.status).toBe('holding');
    // Tapping again does not restart or extend the window.
    expect(state.buyer.pressedAt).toBe(T0);
  });

  it('drops the acceptance when the window runs out, and a new tap starts over', () => {
    const one = accept(emptyState(), 'buyer', T0);
    const late = T0 + ACCEPT_WINDOW_MS + GRACE_MS + 1;

    const tooLate = accept(one, 'seller', late);
    expect(tooLate.status).toBe('holding'); // the seller's tap is now the first of a new round
    expect(tooLate.buyer.pressedAt).toBeNull();
    expect(firstAcceptedAt(tooLate)).toBe(late);

    const closed = accept(tooLate, 'buyer', late + 2000);
    expect(closed.status).toBe('confirmed');
  });

  it('accepts a tap that arrives just after zero, inside the grace period', () => {
    const one = accept(emptyState(), 'seller', T0);
    const state = accept(one, 'buyer', T0 + ACCEPT_WINDOW_MS + GRACE_MS);
    expect(state.status).toBe('confirmed');
  });

  it('treats heartbeats as heartbeats: they never accept nor withdraw', () => {
    let state = accept(emptyState(), 'buyer', T0);
    state = beat(state, 'buyer', T0 + 1000);
    state = beat(state, 'seller', T0 + 1000);
    expect(state.status).toBe('holding');
    expect(state.buyer.pressedAt).toBe(T0);
    expect(state.seller.pressedAt).toBeNull();
  });

  it('clears an expired acceptance on the next heartbeat', () => {
    const one = accept(emptyState(), 'buyer', T0);
    const later = beat(one, 'seller', T0 + ACCEPT_WINDOW_MS + GRACE_MS + 1);
    expect(later.status).toBe('idle');
    expect(later.buyer.pressedAt).toBeNull();
  });

  it('stays confirmed: nothing after it changes the outcome', () => {
    const done = accept(accept(emptyState(), 'buyer', T0), 'seller', T0 + 10);
    expect(beat(done, 'buyer', T0 + 60_000)).toBe(done);
    expect(accept(done, 'seller', T0 + 60_000)).toBe(done);
  });
});

describe('what each phone sees', () => {
  it('shows the other side that someone accepted, and when the window closes', () => {
    const one = accept(emptyState(), 'buyer', T0);
    const seller = viewFor(one, 'seller', T0 + 1000);
    expect(seller).toMatchObject({ status: 'holding', me: { holding: false }, peer: { holding: true }, windowEndsAt: T0 + ACCEPT_WINDOW_MS });

    const buyer = viewFor(one, 'buyer', T0 + 1000);
    expect(buyer).toMatchObject({ me: { holding: true }, peer: { holding: false } });
  });

  it('hides an acceptance whose window ran out, even before a report clears it', () => {
    const one = accept(emptyState(), 'buyer', T0);
    const view = viewFor(one, 'seller', T0 + ACCEPT_WINDOW_MS + GRACE_MS + 1);
    expect(view).toMatchObject({ status: 'idle', peer: { holding: false }, windowEndsAt: null });
  });

  it('shows both as done once confirmed', () => {
    const done = accept(accept(emptyState(), 'buyer', T0), 'seller', T0 + 10);
    expect(viewFor(done, 'buyer', T0 + 20)).toMatchObject({ status: 'confirmed', me: { holding: true }, peer: { holding: true } });
  });
});

describe('which answer a phone believes', () => {
  // The regression this guards: reports leave every TICK_ACTIVE_MS without waiting, so on a
  // link slower than that every answer is superseded before it lands. Keeping only the answer
  // to the latest report meant keeping none of them, and the phone never learned the other
  // side had accepted: it sat on a countdown that never ended until someone reloaded.
  it('applies an answer that landed after newer reports went out', () => {
    expect(shouldApplyReply(1, 0)).toBe(true);
  });

  it('applies answers that arrive out of order, newest wins', () => {
    let applied = 0;
    for (const id of [1, 3]) {
      expect(shouldApplyReply(id, applied)).toBe(true);
      applied = id;
    }
    // Report 2's answer was overtaken by 3's: it describes an older moment, so it is dropped.
    expect(shouldApplyReply(2, applied)).toBe(false);
  });

  it('never applies the same answer twice', () => {
    expect(shouldApplyReply(7, 7)).toBe(false);
  });
});
