'use client';

// The two-sided confirmation (docs/decisions/0013-accept-within-five-seconds.md).
//
// Buyer and seller each tap "Aceptar". When one accepts, the other sees "El vendedor aceptó.
// Acepta en 5 s" with a countdown; the deal closes when the second one accepts in time. If
// the countdown runs out, the first acceptance is dropped and they start over.
//
// The server owns the clock and decides (lib/confirm/hold.ts). This file sends "I accept"
// or a heartbeat, draws what the server answers, and — once the server says both accepted —
// signs the release (on chain, both phones sign the same transaction: decision 0009).

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { shouldApplyReply, type HoldView, type Role } from '@/lib/confirm/hold';
import { signRelease } from '@/lib/confirm/sign-release';
import { sendEscrowAction } from '@/lib/escrow/client';
import { EscrowError } from '@/lib/escrow/types';
import { friendlyMessage } from '@/lib/user-error';
import { useWallet } from '@/lib/wallet';
import './hold-to-confirm.css';

/** While a window is open: often enough for the countdown and to close without delay. */
const TICK_ACTIVE_MS = 250;
/** While nobody has accepted: enough to notice the other person accepting within a second. */
const TICK_IDLE_MS = 1000;

const RADIUS = 54;
const RING = 2 * Math.PI * RADIUS;

/** Must match the server's ESCROW_MODE. It only says which backend to talk to. */
const ON_CHAIN = process.env.NEXT_PUBLIC_ESCROW_MODE === 'chain';

type Props = { dealId: string; role: Role };

export function HoldToConfirm({ dealId, role }: Props) {
  const wallet = useWallet();
  const router = useRouter();

  const [view, setView] = useState<HoldView | null>(null);
  /** Tapped, and the server has not answered that tap yet. */
  const [sending, setSending] = useState(false);
  const [expired, setExpired] = useState(false);
  const [releasing, setReleasing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const acceptRef = useRef(false);
  const viewRef = useRef<HoldView | null>(null);
  /** The server's clock minus ours, so the countdown can run without asking anyone. */
  const offsetRef = useRef(0);
  const seqRef = useRef(0);
  /** The newest report whose answer we already applied, so a late one cannot undo it. */
  const appliedRef = useRef(0);
  const haltedRef = useRef(false);
  const releasedRef = useRef(false);
  const aliveRef = useRef(true);
  const kickRef = useRef<() => void>(() => {});
  const ringRef = useRef<SVGCircleElement>(null);
  const countRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);

  const absorb = useCallback((next: HoldView) => {
    const previous = viewRef.current;
    viewRef.current = next;
    setView(next);

    if (next.windowEndsAt !== null) setExpired(false);
    // The other side accepted: a short buzz so a phone in a pocket still notices.
    if (!previous?.peer.holding && next.peer.holding && next.status !== 'confirmed') buzz(30);
    // A window that was open closed without both: tell them, so nobody waits for nothing.
    if (previous?.status === 'holding' && next.status === 'idle') {
      setExpired(true);
      buzz(45);
    }
    if (next.status === 'confirmed') {
      haltedRef.current = true;
      if (previous?.status !== 'confirmed') buzz([25, 45, 25]);
    }
  }, []);

  const report = useCallback(async () => {
    const id = ++seqRef.current;
    const sentAt = Date.now();
    // An acceptance goes out once; every other report is a heartbeat that reads the state.
    const pressed = acceptRef.current;
    acceptRef.current = false;
    try {
      const token = await wallet.getAccessToken();
      const response = await fetch(`/api/deals/${dealId}/confirm-hold`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token ?? ''}` },
        body: JSON.stringify({ pressed }),
      });
      const body = (await response.json()) as HoldView | { error: { code: string; message: string } };
      if (pressed) setSending(false);
      if (!aliveRef.current) return;
      // Answers can land out of order, and on a link slower than TICK_ACTIVE_MS several are
      // in the air at once. Apply one only if it is newer than the newest already applied
      // (lib/confirm/hold.ts). An answer to our own acceptance always counts: it is the
      // first one that knows we accepted.
      if (!pressed && !shouldApplyReply(id, appliedRef.current)) return;
      appliedRef.current = Math.max(appliedRef.current, id);

      if ('error' in body) {
        // 409 means the deal is no longer waiting for this (someone cancelled, or we just
        // closed it ourselves and the page has not caught up). Stop, do not nag.
        haltedRef.current = true;
        if (response.status !== 409) setError(body.error.message);
        return;
      }

      // Halve the round trip to line up the two clocks; the countdown is drawn from this.
      offsetRef.current = body.serverNow - (sentAt + Date.now()) / 2;
      setError(null);
      absorb(body);
    } catch {
      // A lost heartbeat is not worth a message: the next one is a moment away. A lost
      // acceptance is sent again with the next report.
      if (pressed) acceptRef.current = true;
    }
  }, [absorb, dealId, wallet]);

  // One loop: it sends the acceptance when there is one and brings back the state.
  useEffect(() => {
    if (!wallet.address) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;

    const loop = () => {
      if (stopped || haltedRef.current) return;
      if (document.visibilityState === 'visible' || acceptRef.current) void report();
      const busy = acceptRef.current || viewRef.current?.status === 'holding';
      timer = setTimeout(loop, busy ? TICK_ACTIVE_MS : TICK_IDLE_MS);
    };

    // Accepting must not wait out an idle second, so a tap restarts the loop at once.
    kickRef.current = () => {
      clearTimeout(timer);
      loop();
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') kickRef.current();
    };
    document.addEventListener('visibilitychange', onVisibility);
    loop();

    return () => {
      stopped = true;
      clearTimeout(timer);
      kickRef.current = () => {};
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [report, wallet.address]);

  const accept = useCallback(() => {
    if (haltedRef.current || viewRef.current?.me.holding) return;
    acceptRef.current = true;
    setSending(true);
    setExpired(false);
    buzz(10);
    kickRef.current();
  }, []);

  // The countdown and the ring are drawn from the server's deadline, never from a reply,
  // so they run smoothly between reports.
  useEffect(() => {
    let frame = 0;
    const paint = () => {
      const current = viewRef.current;
      let left = 0; // fraction of the window still open
      if (current?.status === 'confirmed') left = 0;
      else if (current?.windowEndsAt != null) {
        left = clamp((current.windowEndsAt - (Date.now() + offsetRef.current)) / current.windowMs);
      }
      const shownRing = current?.status === 'confirmed' ? 1 : left;
      if (ringRef.current) ringRef.current.style.strokeDashoffset = String(RING * (1 - shownRing));
      if (countRef.current) {
        countRef.current.textContent =
          current?.windowEndsAt != null && current.status !== 'confirmed' ? String(Math.max(1, Math.ceil(left * (current.windowMs / 1000)))) : '';
      }
      frame = requestAnimationFrame(paint);
    };
    frame = requestAnimationFrame(paint);
    return () => cancelAnimationFrame(frame);
  }, []);

  const release = useCallback(async () => {
    setReleasing(true);
    setError(null);
    try {
      // On chain the program takes both signatures, so both phones sign the same
      // transaction (decision 0009). The mock has no signatures: the buyer posts the
      // action and the server checks the handshake instead.
      if (ON_CHAIN) await signRelease(dealId, wallet);
      else await sendEscrowAction({ type: 'confirm_handover', dealId }, wallet);
    } catch (err) {
      // The other phone already closed it, or the order moved on: the page will show it.
      if (err instanceof EscrowError && err.code === 'InvalidStatus') return;
      // Both already accepted, it is the payment that did not go through. No automatic
      // retry (it would hammer the RPC): "Reintentar el cierre" does it on demand.
      setError(err instanceof EscrowError ? err.message : friendlyMessage(err));
    } finally {
      setReleasing(false);
      router.refresh();
    }
  }, [dealId, router, wallet]);

  // On chain both sides sign, so both run this. In the mock only the buyer submits.
  useEffect(() => {
    if (view?.status !== 'confirmed' || releasedRef.current) return;
    if (!ON_CHAIN && role !== 'buyer') return;
    releasedRef.current = true;
    void release();
  }, [view?.status, role, release]);

  useEffect(() => {
    if (!expired) return;
    const id = setTimeout(() => setExpired(false), 4000);
    return () => clearTimeout(id);
  }, [expired]);

  if (!wallet.ready) return <p className="muted">Cargando…</p>;
  if (!wallet.address) {
    return (
      <button type="button" className="button button-primary" onClick={() => wallet.login()}>
        Entra para cerrar el trato
      </button>
    );
  }

  const done = view?.status === 'confirmed';
  const mine = (view?.me.holding ?? false) || sending;
  const theirs = view?.peer.holding ?? false;
  const other = role === 'buyer' ? 'vendedor' : 'comprador';

  return (
    <div className="hold" data-state={done ? 'done' : theirs && !mine ? 'together' : mine ? 'waiting' : 'idle'}>
      <button
        type="button"
        className="hold-button"
        aria-label={theirs && !mine ? `El ${other} aceptó. Toca para aceptar y cerrar el trato` : 'Aceptar y cerrar el trato'}
        aria-pressed={mine}
        disabled={done || mine}
        onClick={accept}
      >
        <svg className="hold-ring" viewBox="0 0 120 120" aria-hidden="true">
          <circle className="hold-ring-track" cx="60" cy="60" r={RADIUS} />
          <circle ref={ringRef} className="hold-ring-fill" cx="60" cy="60" r={RADIUS} strokeDasharray={RING} strokeDashoffset={RING} />
        </svg>
        <span className="hold-face">
          <span ref={countRef} className="hold-count" aria-hidden="true" />
          <span className="hold-label">{done ? '✓' : mine ? 'Aceptado' : 'Aceptar'}</span>
        </span>
      </button>

      <p className="hold-message" aria-live="polite">
        {message({ done, releasing, mine, theirs, expired, role, other })}
      </p>

      <div className="hold-sides" aria-hidden="true">
        <span className="hold-side" data-holding={mine || done}>
          Tú
        </span>
        <span className="hold-side" data-holding={theirs}>
          {role === 'buyer' ? 'Vendedor' : 'Comprador'}
        </span>
      </div>

      {error && (
        <p className="error" role="alert">
          {error}
          {done && (
            <button type="button" className="link-button" onClick={() => void release()} disabled={releasing}>
              Reintentar el cierre
            </button>
          )}
        </p>
      )}
    </div>
  );
}

function message({
  done,
  releasing,
  mine,
  theirs,
  expired,
  role,
  other,
}: {
  done: boolean;
  releasing: boolean;
  mine: boolean;
  theirs: boolean;
  expired: boolean;
  role: Role;
  other: string;
}): string {
  if (done) {
    if (releasing) return 'Cerrando el trato entre los dos…';
    return role === 'buyer' ? '¡Listo! Le pagamos al vendedor y ya puedes descargar.' : '¡Listo! Trato cerrado.';
  }
  if (theirs && !mine) return `El ${other} aceptó. Acepta antes de que termine la cuenta.`;
  if (mine) return `Aceptaste. Esperando que el ${other} acepte…`;
  if (expired) return 'Se acabó el tiempo. Vuelvan a aceptar.';
  return `Toca Aceptar cuando estés conforme. El ${other} tendrá 5 segundos para aceptar también.`;
}

const clamp = (value: number) => Math.min(1, Math.max(0, value));

function buzz(pattern: number | number[]) {
  if (typeof navigator !== 'undefined' && 'vibrate' in navigator) navigator.vibrate(pattern);
}
