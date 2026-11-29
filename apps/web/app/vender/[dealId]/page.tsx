import type { Metadata } from 'next';
import Link from 'next/link';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import QRCode from 'qrcode';
import { isConfirmable } from '@/lib/confirm/deal';
import { getDeal, isDealId } from '@/lib/deals';
import { getOrder } from '@/lib/escrow/server';
import type { Order } from '@/lib/escrow/types';
import { formatClp } from '@/lib/format';
import { AutoRefresh } from '@/components/auto-refresh';
import { DeliverForm } from './deliver-form';
import { ShareActions } from './share-actions';
import SiteHeader from '../../site-header';

export const metadata: Metadata = { title: 'Comparte tu venta | Closeby' };

// Seller's screen after publishing (docs/flows/digital-sale.md, step 2).
// The link and the QR encode the same public URL, /deals/[dealId].
export default async function SharePage({ params }: PageProps<'/vender/[dealId]'>) {
  const { dealId } = await params;
  if (!isDealId(dealId)) notFound();

  // Deal first: in chain mode the order's address is derived from its seller.
  const deal = await getDeal(dealId);
  const order = deal ? await getOrder(dealId, deal.seller) : null;
  if (!deal) notFound();
  // An on-demand sale is a digital deal whose asset has not been delivered yet.
  const awaitingDelivery = deal.kind === 'digital' && !deal.content_hash;
  const status =
    order?.kind === 'physical'
      ? physicalSellerStatus(order, deal.price_clp)
      : sellerStatus(order, deal.price_clp, awaitingDelivery);
  const finished = order?.status === 'Released' || order?.status === 'Refunded';
  const waitingForBoth = isConfirmable(order);

  const url = `${await origin()}/deals/${dealId}`;
  // Rendered on the server as inline SVG: no QR code library is shipped to the browser.
  const qrSvg = await QRCode.toString(url, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' });

  return (
    <>
      <SiteHeader deal />
      <main className="app-page stack">
        <h1>{order?.status === 'Created' ? '¡Tu venta está publicada!' : 'Tu venta'}</h1>
        <section className="card stack">
          <strong>{deal.title}</strong>
          <span>{formatClp(deal.price_clp)}</span>
        </section>

        <section className="card stack" aria-live="polite">
          <strong>{status.title}</strong>
          <small className="muted">{status.detail}</small>
        </section>
        {!finished && <AutoRefresh />}

        {awaitingDelivery && order?.status === 'Funded' && <DeliverForm dealId={dealId} />}

        {order?.status === 'Created' && <ShareActions url={url} title={deal.title} />}

        {order?.status === 'Created' && (
          <figure className="qr" aria-label="Código QR del link de tu venta" dangerouslySetInnerHTML={{ __html: qrSvg }} />
        )}

        {/* The deal closes on the deal page, and it takes the seller too (decision 0008), so
            when it is waiting for them that link is the main thing on this screen. */}
        {waitingForBoth ? (
          <Link className="button button-primary" href={`/deals/${dealId}`}>
            {order?.kind === 'physical' ? 'Ver el encuentro y cerrar el trato' : 'Cerrar el trato con el comprador'}{' '}
            <span aria-hidden="true">→</span>
          </Link>
        ) : order?.kind === 'physical' && order.status !== 'Created' ? (
          <Link className="button button-primary" href={`/deals/${dealId}`}>
            Ver el encuentro y responder <span aria-hidden="true">→</span>
          </Link>
        ) : (
          <Link href={`/deals/${dealId}`}>Ver cómo la ve el comprador</Link>
        )}
      </main>
    </>
  );
}

/** What the seller sees for each escrow status (docs/flows/digital-sale.md, "Status shown to users"). */
function sellerStatus(order: Order | null, priceClp: number, awaitingDelivery: boolean): { title: string; detail: string } {
  const price = formatClp(priceClp);
  switch (order?.status) {
    case 'Created':
      return { title: 'Esperando comprador', detail: 'Comparte el link. Te avisamos aquí cuando alguien compre.' };
    case 'Funded':
      // On demand: the money is already held, and what is missing is the work itself.
      if (awaitingDelivery) {
        return {
          title: `Te pagaron ${price} por adelantado`,
          detail: `Su plata está protegida mientras trabajas. Sube el encargo antes del ${formatDeadline(order.claimDeadline)} o se le devuelve.`,
        };
      }
      return {
        title: `Un comprador reservó ${price}`,
        detail: `Su plata está protegida. Se te paga cuando confirme que recibió el activo digital. Si no lo desbloquea antes del ${formatDeadline(order.claimDeadline)}, se le devuelve.`,
      };
    case 'Delivered':
      return {
        title: 'El comprador ya tiene tu activo digital',
        detail: `Cierren el trato juntos: uno toca Aceptar y el otro acepta dentro de 5 segundos y te pagamos al instante. Si no lo cierran, se te paga igual el ${formatDeadline(order.releaseDeadline)}.`,
      };
    case 'Released':
      return { title: `✅ Te pagaron ${price}`, detail: 'Trato hecho.' };
    case 'Refunded':
      return { title: 'La compra se canceló', detail: 'Le devolvimos la plata al comprador antes de que recibiera el activo digital.' };
    default:
      return { title: 'Preparando tu venta…', detail: 'Recarga en unos segundos.' };
  }
}

/** In-person: what the seller sees (docs/in-person-proposal.md). Actions live on the deal page. */
function physicalSellerStatus(order: Order, priceClp: number): { title: string; detail: string } {
  const price = formatClp(priceClp);
  switch (order.status) {
    case 'Created':
      return { title: 'Esperando que alguien reserve', detail: 'Comparte el link. El comprador propone día, hora y lugar, y paga al reservar.' };
    case 'Funded':
      return {
        title: `Te reservaron ${price} para el ${formatDeadline(order.meetingTime)}`,
        detail: `Acepta o rechaza el encuentro antes del ${formatDeadline(order.acceptDeadline)}. Si no respondes, se le devuelve la plata.`,
      };
    case 'Scheduled':
      return {
        title: `Encuentro agendado: ${formatDeadline(order.meetingTime)}`,
        detail: `Lleva el producto. Te pagan ${price} cuando cierren el trato juntos, los dos manteniendo presionado el botón a la vez.`,
      };
    case 'Released':
      return { title: `✅ Te pagaron ${price}`, detail: 'Trato hecho.' };
    case 'Refunded':
      return { title: 'El trato se canceló', detail: 'La plata volvió al comprador.' };
    default:
      return { title: 'Preparando tu venta…', detail: 'Recarga en unos segundos.' };
  }
}

function formatDeadline(unixSecs: number | null): string {
  if (!unixSecs) return 'por confirmar';
  return new Intl.DateTimeFormat('es-CL', {
    weekday: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'America/Santiago',
  }).format(new Date(unixSecs * 1000));
}

/** Public origin of this request (works on localhost and on Vercel previews). */
async function origin(): Promise<string> {
  const h = await headers();
  const host = h.get('x-forwarded-host') ?? h.get('host') ?? 'localhost:3000';
  const proto = h.get('x-forwarded-proto') ?? (host.startsWith('localhost') ? 'http' : 'https');
  return `${proto}://${host}`;
}
