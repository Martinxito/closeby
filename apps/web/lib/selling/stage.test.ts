// The colour on the account screen is the status, so this is what makes the screen honest.
import { describe as group, expect, it } from 'vitest';
import type { Order } from '../escrow/types';
import { describe, stageOf } from './stage';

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
    status: 'Created',
    claimDeadline: null,
    releaseDeadline: null,
    meetingTime: null,
    placeHash: null,
    acceptDeadline: null,
    lastSignature: null,
    ...over,
  };
}

group('how far along a sale is', () => {
  it('is white while nobody has asked for it', () => {
    expect(stageOf(order({ status: 'Created', buyer: null }), false)).toBe(0);
  });

  it('darkens once someone paid and the two have to close it', () => {
    expect(stageOf(order({ status: 'Funded' }), false)).toBe(2);
    // Orders the old flow unlocked are in the same place: waiting for both.
    expect(stageOf(order({ status: 'Delivered' }), false)).toBe(2);
  });

  it('sits in the middle while the seller still owes the file', () => {
    // An on-demand commission: paid for, but the next move is the seller's, not the buyer's.
    expect(stageOf(order({ status: 'Funded' }), true)).toBe(1);
  });

  it('walks an in-person sale through the same three shades', () => {
    const meeting = { kind: 'physical' } as const;
    expect(stageOf(order({ ...meeting, status: 'Created', buyer: null }), false)).toBe(0);
    expect(stageOf(order({ ...meeting, status: 'Funded' }), false)).toBe(1);
    expect(stageOf(order({ ...meeting, status: 'Scheduled' }), false)).toBe(2);
  });

  it('never goes backwards as a deal advances', () => {
    // The whole promise of the colour: deeper means further along, always.
    const digital = (['Created', 'Funded', 'Delivered'] as const).map((status) => stageOf(order({ status }), false));
    expect(digital).toEqual([0, 2, 2]);
    const physical = (['Created', 'Funded', 'Scheduled'] as const).map((status) =>
      stageOf(order({ kind: 'physical', status }), false),
    );
    expect(physical).toEqual([0, 1, 2]);
  });
});

group('leaving the list', () => {
  it('drops a sale once it is closed', () => {
    expect(stageOf(order({ status: 'Released' }), false)).toBeNull();
  });

  it('drops a cancelled one too: the list is only what is still live', () => {
    expect(stageOf(order({ status: 'Refunded' }), false)).toBeNull();
  });

  it('keeps a sale whose order could not be read, rather than pretending it closed', () => {
    // Vanishing from this list means "done". A failed read must not be able to say that.
    expect(stageOf(null, false)).toBe(0);
  });
});

group('what each stage says', () => {
  it('tells the seller what to do, not just where things stand', () => {
    expect(describe(1, 'digital').detail).toMatch(/sube el archivo/i);
    expect(describe(1, 'physical').detail).toMatch(/hora y el lugar/i);
    expect(describe(2, 'digital').detail).toMatch(/presionado/i);
  });

  it('says nothing about wallets, tokens or signatures', () => {
    // Rule 2 of docs/product.md: no crypto words on screen.
    const banned = /wallet|token|firma|transacci|blockchain|solana|usdc|cripto/i;
    for (const kind of ['digital', 'physical'] as const) {
      for (const stage of [0, 1, 2] as const) {
        const { status, detail } = describe(stage, kind);
        expect(`${status} ${detail}`).not.toMatch(banned);
      }
    }
  });
});
