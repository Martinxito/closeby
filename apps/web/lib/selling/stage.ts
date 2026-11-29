// How far along a sale is, from the seller's side.
//
// The account screen paints each item by this and nothing else: white while nobody has
// asked for it, violet once someone has, deeper violet while it waits for the two of them
// to hold their button. The colour *is* the status, so the rule that picks it lives here on
// its own, pure and tested, rather than inside a component where it would be hard to check.
//
// Three steps because three things can be true. A fourth shade would be decoration.

import type { Order, OrderKind } from '../escrow/types';

/** 0 published · 1 someone asked for it · 2 waiting for both to close it. */
export type Stage = 0 | 1 | 2;

/** One row of "Lo que tienes en venta". Built on the server, painted by the browser. */
export type SellingItem = {
  dealId: string;
  title: string;
  priceClp: number;
  kind: OrderKind;
  stage: Stage;
  status: string;
  detail: string;
};

/**
 * Where this sale stands, or `null` when it has no business being in the list any more.
 *
 * A closed deal leaves, and so does a cancelled one: the list is what is still live, so the
 * seller can read the whole screen at a glance without filtering finished things out by eye.
 *
 * `awaitingAsset` is a digital sale whose file the seller still owes (an on-demand
 * commission): the money is in, but the next move is theirs, not the buyer's.
 */
export function stageOf(order: Order | null, awaitingAsset: boolean): Stage | null {
  // A deal row is only written once its order exists on-chain, so a missing order here is a
  // read that failed, not a sale that never started. Show it as published rather than
  // dropping it: a sale vanishing from this list means "closed", and this one is not.
  if (!order) return 0;
  if (order.status === 'Released' || order.status === 'Refunded') return null;
  if (order.status === 'Created') return 0;

  // In person: Funded means a buyer proposed a time and place and is waiting on the seller.
  if (order.kind === 'physical') return order.status === 'Scheduled' ? 2 : 1;

  // Digital: the money is in. Either the seller still owes the file, or the only thing left
  // is the two of them closing it together (decision 0010).
  return awaitingAsset ? 1 : 2;
}

/** What that stage says to the seller. One sentence of state, one of what to do about it. */
export function describe(stage: Stage, kind: OrderKind): { status: string; detail: string } {
  if (stage === 0) {
    return { status: 'Publicada', detail: 'Comparte el link para que alguien la compre.' };
  }
  if (stage === 1) {
    return kind === 'physical'
      ? { status: 'Te proponen una junta', detail: 'Revisa la hora y el lugar para aceptarla.' }
      : { status: 'Te lo encargaron', detail: 'Sube el archivo para poder cerrar el trato.' };
  }
  return kind === 'physical'
    ? { status: 'Esperando que lo cierren', detail: 'En la junta, los dos mantienen presionado el botón.' }
    : { status: 'Esperando que lo cierren', detail: 'Los dos mantienen presionado el botón y te pagamos.' };
}
