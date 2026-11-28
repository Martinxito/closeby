// The two-handed confirmation (docs/decisions/0006-two-sided-confirmation.md).
//
//   POST { pressed }  "I am holding my button" / "I let go". The server stamps the moment
//                     the report arrives and answers with what this side should see.
//
// Both phones call this several times a second while something is happening, and once a
// second while nothing is. It is the only transport: the same request writes and reads.
import { NextResponse } from 'next/server';
import { authenticate } from '@/lib/auth/server';
import { applyHold, resolveParty } from '@/lib/confirm/session';
import { isDealId } from '@/lib/deals';

export async function POST(request: Request, { params }: RouteContext<'/api/deals/[dealId]/confirm-hold'>) {
  const { dealId } = await params;
  if (!isDealId(dealId)) return error(404, 'NotFound', 'No encontramos esta venta.');

  const viewer = await authenticate(request);
  if (!viewer) return error(401, 'Unauthorized', 'Entra para continuar.');

  const body = (await request.json().catch(() => null)) as { pressed?: unknown } | null;
  if (typeof body?.pressed !== 'boolean') return error(400, 'BadRequest', 'Falta saber si estás manteniendo el botón.');

  // Which side of the deal is calling. Never from the body: an address proves nothing.
  const party = await resolveParty(dealId, viewer);
  if (!party.ok) return error(party.status, party.code, party.message);

  try {
    return json(await applyHold(dealId, { role: party.role, pressed: body.pressed }));
  } catch (err) {
    console.error(err);
    return error(500, 'Internal', 'Perdimos la conexión con el otro teléfono. Suelten y vuelvan a intentarlo.');
  }
}

function json(body: unknown) {
  return NextResponse.json(body, { headers: { 'Cache-Control': 'no-store' } });
}

function error(status: number, code: string, message: string) {
  return NextResponse.json({ error: { code, message } }, { status, headers: { 'Cache-Control': 'no-store' } });
}
