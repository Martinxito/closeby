// Closing a deal in chain mode: the two signatures that pay the seller
// (docs/decisions/0009-release-takes-both-signatures.md).
//
//   GET          the transaction both sides must sign, built once and the same for both.
//   GET ?state   who has signed so far, without touching the transaction. The side that
//                signed first polls this while it waits for the other one.
//   POST { transaction }  that transaction, signed by whoever is calling. Once the other
//                side's signature is in too, the server adds the fee payer's and sends it.
//
// Mock mode does not come through here: there are no signatures to collect, so the buyer
// posts the action to /api/escrow/mock, which checks the handshake the same way.
import { NextResponse } from 'next/server';
import { authenticate } from '@/lib/auth/server';
import { addReleaseSignature, closedSignature, releaseDraft, releaseState } from '@/lib/confirm/release';
import { isDealId } from '@/lib/deals';
import { escrowMode } from '@/lib/escrow/server';
import { EscrowError } from '@/lib/escrow/types';

export async function GET(request: Request, { params }: RouteContext<'/api/deals/[dealId]/release'>) {
  // Polling must not rebuild the transaction: that would throw away the signature the
  // waiting side already handed in.
  const onlyState = new URL(request.url).searchParams.has('state');
  return handle(request, params, async (dealId, viewer) => {
    // Already sent by the other phone: that is success for this one too, not an error.
    const closed = await closedSignature(dealId);
    if (closed) return { signature: closed, mine: true, theirs: true };
    if (onlyState) return releaseState(dealId, viewer);
    const [draft, state] = await Promise.all([releaseDraft(dealId), releaseState(dealId, viewer)]);
    return { ...draft, ...state };
  });
}

export async function POST(request: Request, { params }: RouteContext<'/api/deals/[dealId]/release'>) {
  const body = (await request.json().catch(() => null)) as { transaction?: unknown } | null;
  return handle(request, params, async (dealId, viewer) => {
    if (typeof body?.transaction !== 'string') throw new EscrowError('InvalidStatus', 'Falta la transacción firmada.');
    return addReleaseSignature(dealId, viewer, body.transaction);
  });
}

async function handle(
  request: Request,
  params: Promise<{ dealId: string }>,
  run: (dealId: string, viewer: string) => Promise<unknown>,
) {
  if (escrowMode() !== 'chain') return error(404, 'NotFound', 'Chain mode is disabled.');

  const { dealId } = await params;
  if (!isDealId(dealId)) return error(404, 'NotFound', 'No encontramos esta venta.');

  const viewer = await authenticate(request);
  if (!viewer) return error(401, 'Unauthorized', 'Entra para continuar.');

  try {
    return json(await run(dealId, viewer));
  } catch (err) {
    if (err instanceof EscrowError) return error(409, err.code, err.message);
    console.error(err);
    return error(502, 'Internal', 'No pudimos cerrar el trato. Intenten de nuevo.');
  }
}

function json(body: unknown) {
  return NextResponse.json(body, { headers: { 'Cache-Control': 'no-store' } });
}

function error(status: number, code: string, message: string) {
  return NextResponse.json({ error: { code, message } }, { status, headers: { 'Cache-Control': 'no-store' } });
}
