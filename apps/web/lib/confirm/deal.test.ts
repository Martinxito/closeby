import { describe, expect, it } from 'vitest';
import type { Order } from '../escrow/types';
import { holdRoleFor, isConfirmable, needsUnlock, roleFor } from './deal';

const SELLER = 'S'.repeat(44);
const BUYER = 'B'.repeat(44);
const STRANGER = 'X'.repeat(44);

function order(over: Partial<Order> = {}): Order {
  return {
    dealId: '1',
    kind: 'digital',
    seller: SELLER,
    buyer: BUYER,
    amount: 1000,
    contentHash: 'ab'.repeat(32),
    status: 'Delivered',
    claimDeadline: null,
    releaseDeadline: null,
    meetingTime: null,
    placeHash: null,
    acceptDeadline: null,
    lastSignature: null,
    ...over,
  };
}

describe('when a deal is waiting for both', () => {
  it('waits from the moment the money is in, because the hold is the handover', () => {
    // Decision 0010: the buyer does not unlock first and close afterwards. Holding the
    // button together is what unlocks the file, so a paid deal is already waiting.
    expect(isConfirmable(order({ status: 'Funded' }))).toBe(true);
    expect(isConfirmable(order({ status: 'Created', buyer: null }))).toBe(false);
  });

  it('still waits on orders the old flow unlocked', () => {
    expect(isConfirmable(order({ status: 'Delivered' }))).toBe(true);
  });

  it('waits once an in-person meeting is agreed', () => {
    const meeting = { kind: 'physical' } as const;
    expect(isConfirmable(order({ ...meeting, status: 'Scheduled' }))).toBe(true);
    // Funded means the seller has not accepted the meeting yet.
    expect(isConfirmable(order({ ...meeting, status: 'Funded' }))).toBe(false);
  });

  it('is over once the money moved', () => {
    expect(isConfirmable(order({ status: 'Released' }))).toBe(false);
    expect(isConfirmable(order({ status: 'Refunded' }))).toBe(false);
    expect(isConfirmable(null)).toBe(false);
  });
});

describe('whose button is whose', () => {
  it('gives each party their own side and nobody else one', () => {
    expect(roleFor(order(), BUYER)).toBe('buyer');
    expect(roleFor(order(), SELLER)).toBe('seller');
    expect(roleFor(order(), STRANGER)).toBeNull();
    expect(roleFor(order(), null)).toBeNull();
  });

  it('shows no button while the deal is not waiting for one', () => {
    expect(holdRoleFor(order({ status: 'Created', buyer: null }), BUYER)).toBeNull();
    expect(holdRoleFor(order({ status: 'Released' }), BUYER)).toBeNull();
    expect(holdRoleFor(order(), STRANGER)).toBeNull();
    expect(holdRoleFor(order(), SELLER)).toBe('seller');
  });

  it('does not list the unlock twice', () => {
    // What `closeActions` is built on: a paid digital deal still has to be unlocked, and
    // closing is what does it. An in-person deal has nothing to unlock, and neither does a
    // digital one the old flow already opened — closing them is only the payment.
    expect(needsUnlock(order({ status: 'Funded' }))).toBe(true);
    expect(needsUnlock(order({ status: 'Delivered' }))).toBe(false);
    expect(needsUnlock(order({ kind: 'physical', status: 'Scheduled' }))).toBe(false);
  });

  it('gives one side only to someone who is both, so they cannot close it alone', () => {
    // The escrow forbids buying from yourself (BuyerIsSeller). If it ever got through, that
    // person holds one button and the other stays untouched: the deal sticks, it does not
    // close. Failing that way round is the right one.
    expect(roleFor(order({ buyer: SELLER }), SELLER)).toBe('buyer');
  });
});
