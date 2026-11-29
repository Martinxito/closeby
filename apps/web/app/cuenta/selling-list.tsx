'use client';

// "Lo que tienes en venta": the seller's live inventory, painted by how far along each
// sale is (lib/selling/stage.ts).
//
// The colour is the information. White while nobody has asked for a sale, violet once
// someone has, deep violet while it waits for the two of them to hold their button. A sale
// that closes or is cancelled leaves the list, so what is on screen is always what is live
// and the seller can read the whole thing without filtering anything out by eye.
//
// It refreshes on its own, because the thing that changes is the other person's move.

import { FileArrowUp, Handshake } from '@phosphor-icons/react';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { formatClp } from '@/lib/format';
import type { SellingItem } from '@/lib/selling/stage';
import { UserError, friendlyMessage } from '@/lib/user-error';
import { useWallet } from '@/lib/wallet';
import './selling-list.css';

/** Matches <AutoRefresh>, so every screen in the app moves at the same pace. */
const REFRESH_MS = 10_000;

export function SellingList() {
  const wallet = useWallet();
  const [items, setItems] = useState<SellingItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (): Promise<SellingItem[]> => {
    const token = await wallet.getAccessToken();
    if (!token) throw new UserError('Entra para ver lo que tienes en venta.');

    const response = await fetch('/api/deals/selling', { headers: { Authorization: `Bearer ${token}` } });
    const body = (await response.json()) as { items: SellingItem[] } | { error: { message: string } };
    // The route answers in Spanish, written for the user.
    if ('error' in body) throw new UserError(body.error.message);
    return body.items;
  }, [wallet]);

  useEffect(() => {
    if (!wallet.address) return;
    let stopped = false;

    const run = async () => {
      try {
        const next = await load();
        if (stopped) return;
        setItems(next);
        setError(null);
      } catch (err) {
        // Keep whatever is on screen: a stale list reads better than an empty one, and the
        // next attempt is ten seconds away.
        if (!stopped) setError(friendlyMessage(err, 'No pudimos revisar tus ventas.'));
      }
    };

    void run();
    const id = setInterval(() => {
      if (document.visibilityState === 'visible') void run();
    }, REFRESH_MS);

    return () => {
      stopped = true;
      clearInterval(id);
    };
  }, [wallet.address, load]);

  // Logged out, the panel above already offers the way in; a second prompt would be noise.
  if (!wallet.ready || !wallet.address) return null;

  return (
    <section className="stack" aria-labelledby="selling-heading">
      <h2 className="section-title" id="selling-heading">
        Lo que tienes en venta
      </h2>

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      <div aria-live="polite">
        {items === null && !error && <Skeleton />}

        {items?.length === 0 && (
          <p className="muted selling-empty">Todavía no tienes nada en venta. Publica algo acá arriba y aparecerá en esta lista.</p>
        )}

        {items !== null && items.length > 0 && (
          <ul className="selling-list">
            {items.map((item) => (
              <li key={item.dealId}>
                <Link className="selling-row" href={`/vender/${item.dealId}`} data-stage={item.stage}>
                  <span className="selling-icon" aria-hidden="true">
                    {item.kind === 'digital' ? <FileArrowUp weight="bold" /> : <Handshake weight="bold" />}
                  </span>
                  <strong className="selling-title">{item.title}</strong>
                  <span className="selling-price">{formatClp(item.priceClp)}</span>
                  <span className="selling-status">{item.status}</span>
                  <span className="selling-detail">{item.detail}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

/** The shape the rows will have, so the list does not jump when the answer lands. */
function Skeleton() {
  return (
    <ul className="selling-list" aria-hidden="true">
      {[0, 1].map((row) => (
        <li key={row}>
          <div className="selling-row selling-row-ghost">
            <span className="selling-icon" />
            <span className="selling-ghost-line selling-ghost-title" />
            <span className="selling-ghost-line selling-ghost-price" />
            <span className="selling-ghost-line selling-ghost-status" />
            <span className="selling-ghost-line selling-ghost-detail" />
          </div>
        </li>
      ))}
    </ul>
  );
}
