// What the seller still has in play, for "Lo que tienes en venta" (app/cuenta).
//
// The server decides everything the browser paints: who is asking comes from the session
// token, the sales come from that seller's rows, and each one's stage is read from the
// escrow, never from the request. Nothing private leaves: no file path, no meeting place,
// only what a seller already knows about their own sale.
import { NextResponse } from 'next/server';
import { authenticate } from '@/lib/auth/server';
import { listDealsBySeller } from '@/lib/deals';
import { getOrders } from '@/lib/escrow/server';
import { describe, stageOf, type SellingItem } from '@/lib/selling/stage';

export async function GET(request: Request) {
  const seller = await authenticate(request);
  if (!seller) return error(401, 'Unauthorized', 'Entra para ver lo que tienes en venta.');

  try {
    const deals = await listDealsBySeller(seller);
    const orders = await getOrders(deals.map((deal) => ({ dealId: deal.deal_id, seller: deal.seller })));

    const items: SellingItem[] = [];
    for (const deal of deals) {
      // A digital deal with no hash yet is an on-demand commission: the file is still owed.
      const awaitingAsset = deal.kind === 'digital' && !deal.content_hash;
      const stage = stageOf(orders.get(deal.deal_id) ?? null, awaitingAsset);
      if (stage === null) continue; // closed or cancelled: it leaves the list
      items.push({
        dealId: deal.deal_id,
        title: deal.title,
        priceClp: deal.price_clp,
        kind: deal.kind,
        stage,
        ...describe(stage, deal.kind),
      });
    }

    // The ones furthest along first: those are the ones with someone waiting on the other
    // end. Sorting is stable, so sales at the same stage stay in newest-first order.
    items.sort((a, b) => b.stage - a.stage);
    return NextResponse.json({ items }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (err) {
    console.error(err);
    return error(502, 'Internal', 'No pudimos revisar tus ventas. Intenta de nuevo.');
  }
}

function error(status: number, code: string, message: string) {
  return NextResponse.json({ error: { code, message } }, { status, headers: { 'Cache-Control': 'no-store' } });
}
