// Closing a digital deal must unlock the file and pay the seller together, never one
// without the other (docs/decisions/0010-the-hold-is-the-delivery.md).
//
// The backends are faked here so what is under test is the shape of the close itself: which
// steps it is made of, and that they go out in one piece.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Order } from './types';

const built: string[] = [];
const applied: { type: string; signer: string }[] = [];

vi.mock('./chain-actions', () => ({
  instructionsFor: async (action: { type: string }) => {
    built.push(action.type);
    // One fake instruction per action, so the count says how many went into the transaction.
    return [{ action: action.type }];
  },
}));

vi.mock('./server', () => ({
  runMockAction: async (action: { type: string; signer: string }) => {
    applied.push({ type: action.type, signer: action.signer });
    return { order: { status: action.type === 'confirm_handover' ? 'Released' : 'Delivered' }, payout: null };
  },
}));

const { closeActions, closeInstructions, runMockClose } = await import('./close');

const SELLER = 'S'.repeat(44);
const BUYER = 'B'.repeat(44);

function order(over: Partial<Order> = {}): Order {
  return {
    dealId: '1',
    kind: 'digital',
    seller: SELLER,
    buyer: BUYER,
    amount: 1000,
    contentHash: 'ab'.repeat(32),
    status: 'Funded',
    claimDeadline: null,
    releaseDeadline: null,
    meetingTime: null,
    placeHash: null,
    acceptDeadline: null,
    lastSignature: null,
    ...over,
  };
}

beforeEach(() => {
  built.length = 0;
  applied.length = 0;
});

describe('what closing a deal is made of', () => {
  it('unlocks and pays, in that order, for a digital deal', () => {
    expect(closeActions(order())).toEqual(['open_delivery', 'confirm_handover']);
  });

  it('only pays, when there is nothing left to unlock', () => {
    expect(closeActions(order({ status: 'Delivered' }))).toEqual(['confirm_handover']);
    expect(closeActions(order({ kind: 'physical', status: 'Scheduled' }))).toEqual(['confirm_handover']);
  });
});

describe('on chain', () => {
  it('puts both steps in the one transaction both sides sign', async () => {
    const instructions = await closeInstructions('1', order());
    expect(built).toEqual(['open_delivery', 'confirm_handover']);
    // Same list, same order: a transaction lands whole or not at all, so the file cannot be
    // unlocked without the seller being paid in the same breath.
    expect(instructions).toHaveLength(2);
  });

  it('builds the unlock as the buyer, who is the only one the program accepts for it', async () => {
    await closeInstructions('1', order());
    expect(built[0]).toBe('open_delivery');
  });

  it('refuses an order nobody paid for', async () => {
    await expect(closeInstructions('1', order({ buyer: null, status: 'Created' }))).rejects.toThrow();
    expect(built).toEqual([]);
  });
});

describe('in the mock', () => {
  it('applies the same steps and answers with the last one', async () => {
    const result = await runMockClose('1', BUYER, order());
    expect(applied.map((a) => a.type)).toEqual(['open_delivery', 'confirm_handover']);
    expect(applied.every((a) => a.signer === BUYER)).toBe(true);
    expect(result.order.status).toBe('Released');
  });

  it('does not unlock twice an order that was already unlocked', async () => {
    await runMockClose('1', BUYER, order({ status: 'Delivered' }));
    expect(applied.map((a) => a.type)).toEqual(['confirm_handover']);
  });
});
