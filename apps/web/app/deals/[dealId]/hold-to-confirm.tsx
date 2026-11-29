'use client';

// The two-handed confirmation (docs/decisions/0006-two-sided-confirmation.md).
//
// Buyer and seller each hold their own button. The deal closes only when both are pressing
// at the same time for three seconds; letting go at any point puts the count back to zero.
// Starting earlier buys nothing, so there is no advantage in pressing first.
//
// The server owns the clock and decides (lib/confirm/hold.ts). This file reports "pressing"
// or "let go", draws what the server answers, and — on the buyer's phone — signs the release
// once the server says the three seconds happened.

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { HOLD_MS, type HoldView, type Role } from '@/lib/confirm/hold';
import { signRelease } from '@/lib/confirm/sign-release';
import { sendEscrowAction } from '@/lib/escrow/client';
import { EscrowError } from '@/lib/escrow/types';
import { friendlyMessage } from '@/lib/user-error';
import { useWallet } from '@/lib/wallet';
import './hold-to-confirm.css';

/** While someone is pressing. Must stay well under STALE_MS so a lost report is survivable. */
const TICK_ACTIVE_MS = 150;
/** While nobody is: enough to notice the other person getting ready. */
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
  const [held, setHeld] = useState(false);
  const [cancelled, setCancelled] = useState(false);
  const [releasing, setReleasing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const heldRef = useRef(false);
  const viewRef = useRef<HoldView | null>(null);
  /** The server's clock minus ours, so the ring can be drawn without asking anyone. */
  const offsetRef = useRef(0);
  const seqRef = useRef(0);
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

    if (next.overlapStartedAt !== null) setCancelled(false);
    // They were pressing together and now they are not. Only say so if the ring had visibly
    // moved: a quarter-second brush does not deserve a warning.
    if (previous?.overlapStartedAt != null && next.overlapStartedAt === null && next.status !== 'confirmed') {
      if (previous.serverNow - previous.overlapStartedAt > HOLD_MS / 5) {
        setCancelled(true);
        buzz(45);
      }
    }
    if (next.status === 'confirmed') {
      haltedRef.current = true;
      if (previous?.status !== 'confirmed') buzz([25, 45, 25]);
    }
  }, []);

  const report = useCallback(
    async (pressed: boolean) => {
      const id = ++seqRef.current;
      const sentAt = Date.now();
      try {
        const token = await wallet.getAccessToken();
        const response = await fetch(`/api/deals/${dealId}/confirm-hold`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token ?? ''}` },
          body: JSON.stringify({ pressed }),
          // A "let go" still has to leave even if the page is on its way out.
          keepalive: !pressed,
        });
        const body = (await response.json()) as HoldView | { error: { code: string; message: string } };
        // A newer report is already on its way: whatever it answers is the truth, not this.
        if (id !== seqRef.current || !aliveRef.current) return;

        if ('error' in body) {
          // 409 means the deal is no longer waiting for this (someone cancelled, or we just
          // closed it ourselves and the page has not caught up). Stop, do not nag.
          haltedRef.current = true;
          if (response.status !== 409) setError(body.error.message);
          return;
        }

        // Halve the round trip to line up the two clocks; the ring is drawn from this.
        offsetRef.current = body.serverNow - (sentAt + Date.now()) / 2;
        setError(null);
        absorb(body);
      } catch {
        // A dropped report is not worth a message: the next one is milliseconds away, and if
        // it is us who went quiet, the other side sees us let go, which is the safe outcome.
      }
    },
    [absorb, dealId, wallet],
  );

  // One loop for both jobs: it reports whether we are pressing and brings back the answer.
  useEffect(() => {
    if (!wallet.address) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;

    const loop = () => {
      if (stopped || haltedRef.current) return;
      if (document.visibilityState === 'visible') void report(heldRef.current);
      const busy = heldRef.current || viewRef.current?.peer.holding === true;
      timer = setTimeout(loop, busy ? TICK_ACTIVE_MS : TICK_IDLE_MS);
    };

    // Pressing must not wait out an idle second, so press/let go restart the loop at once.
    kickRef.current = () => {
      clearTimeout(timer);
      loop();
    };
    loop();

    return () => {
      stopped = true;
      clearTimeout(timer);
      kickRef.current = () => {};
    };
  }, [report, wallet.address]);

  const press = useCallback(() => {
    if (heldRef.current || haltedRef.current) return;
    heldRef.current = true;
    setHeld(true);
    buzz(10);
    kickRef.current();
  }, []);

  const letGo = useCallback(() => {
    if (!heldRef.current) return;
    heldRef.current = false;
    setHeld(false);
    kickRef.current();
  }, []);

  // Leaving the page, locking the screen or switching apps is letting go. The report may not
  // make it, and it does not have to: silence counts as letting go on the server too.
  useEffect(() => {
    const drop = () => {
      if (!heldRef.current) return;
      heldRef.current = false;
      setHeld(false);
      void report(false);
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') drop();
      else kickRef.current();
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', drop);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', drop);
    };
  }, [report]);

  // The ring is drawn from the shared start time, never from a reply, so it never stutters.
  useEffect(() => {
    const steps = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let frame = 0;
    const paint = () => {
      const current = viewRef.current;
      let done = current?.status === 'confirmed' ? 1 : 0;
      if (current?.overlapStartedAt != null && current.status !== 'confirmed') {
        done = clamp((Date.now() + offsetRef.current - current.overlapStartedAt) / HOLD_MS);
      }
      // No sweeping motion for anyone who asked for less of it: whole seconds instead.
      const shown = steps ? Math.floor(done * 3) / 3 : done;
      if (ringRef.current) ringRef.current.style.strokeDashoffset = String(RING * (1 - shown));
      if (countRef.current) {
        countRef.current.textContent = current?.overlapStartedAt != null && done < 1 ? String(Math.ceil((1 - done) * 3)) : '';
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
      // Let them try again without holding the button for another three seconds: the
      // handshake already happened, it is the payment that did not go through.
      releasedRef.current = false;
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
    if (!cancelled) return;
    const id = setTimeout(() => setCancelled(false), 3000);
    return () => clearTimeout(id);
  }, [cancelled]);

  if (!wallet.ready) return <p className="muted">Cargando…</p>;
  if (!wallet.address) {
    return (
      <button type="button" className="button button-primary" onClick={() => wallet.login()}>
        Entra para cerrar el trato
      </button>
    );
  }

  const status = view?.status ?? 'idle';
  const peerHolding = view?.peer.holding ?? false;
  const together = status === 'holding' && view?.overlapStartedAt != null;
  const done = status === 'confirmed';

  return (
    <div className="hold" data-state={done ? 'done' : together ? 'together' : held || peerHolding ? 'waiting' : 'idle'}>
      <button
        type="button"
        className="hold-button"
        aria-label="Mantén presionado para cerrar el trato"
        aria-pressed={held}
        disabled={done}
        onPointerDown={(event) => {
          // Keep the press even if the finger slides off the button.
          event.currentTarget.setPointerCapture(event.pointerId);
          press();
        }}
        onPointerUp={letGo}
        onPointerCancel={letGo}
        onLostPointerCapture={letGo}
        onKeyDown={(event) => {
          if (event.key !== ' ' && event.key !== 'Enter') return;
          event.preventDefault();
          if (!event.repeat) press();
        }}
        onKeyUp={(event) => {
          if (event.key === ' ' || event.key === 'Enter') letGo();
        }}
        onBlur={letGo}
        onContextMenu={(event) => event.preventDefault()}
      >
        <svg className="hold-ring" viewBox="0 0 120 120" aria-hidden="true">
          <circle className="hold-ring-track" cx="60" cy="60" r={RADIUS} />
          <circle ref={ringRef} className="hold-ring-fill" cx="60" cy="60" r={RADIUS} strokeDasharray={RING} strokeDashoffset={RING} />
        </svg>
        <span className="hold-face">
          <span ref={countRef} className="hold-count" aria-hidden="true" />
          <span className="hold-label">{done ? '✓' : held ? 'No sueltes' : 'Mantén presionado'}</span>
        </span>
      </button>

      <p className="hold-message" aria-live="polite">
        {message({ done, releasing, together, held, peerHolding, cancelled, role })}
      </p>

      <div className="hold-sides" aria-hidden="true">
        <span className="hold-side" data-holding={held}>
          Tú
        </span>
        <span className="hold-side" data-holding={peerHolding}>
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
  together,
  held,
  peerHolding,
  cancelled,
  role,
}: {
  done: boolean;
  releasing: boolean;
  together: boolean;
  held: boolean;
  peerHolding: boolean;
  cancelled: boolean;
  role: Role;
}): string {
  if (done) {
    if (releasing) return 'Cerrando el trato entre los dos…';
    return role === 'buyer' ? '¡Listo! Le pagamos al vendedor y ya puedes descargar.' : '¡Listo! Trato cerrado.';
  }
  if (together) return 'No suelten hasta que termine.';
  if (held) return 'Esperando a la otra persona…';
  if (peerHolding) return 'La otra persona ya está lista. Mantén presionado.';
  if (cancelled) return 'Alguien soltó antes de tiempo. Vuelvan a intentarlo.';
  return 'Mantengan presionado los dos a la vez, tres segundos.';
}

const clamp = (value: number) => Math.min(1, Math.max(0, value));

function buzz(pattern: number | number[]) {
  if (typeof navigator !== 'undefined' && 'vibrate' in navigator) navigator.vibrate(pattern);
}
