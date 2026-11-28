'use client';

import gsap from 'gsap';
import Image from 'next/image';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

// The three beats of a digital sale (docs/flows/digital-sale.md), told as movement:
// the money goes buyer -> Closeby -> seller, and the asset comes back the other way.
// `money` and `asset` are the node each chip rests on at the end of the step: 0 is the
// buyer, 1 is Closeby, 2 is the seller.
const steps = [
  {
    label: 'Pago',
    status: 'Plata reservada',
    detail: 'El comprador paga. La plata queda protegida y el vendedor todavía no la recibe.',
    symbol: '↳',
    money: 1,
    asset: 1,
  },
  {
    label: 'Entrega',
    status: 'Activo digital desbloqueado',
    detail: 'El comprador desbloquea y descarga lo que compró.',
    symbol: '↓',
    money: 1,
    asset: 0,
  },
  {
    label: 'Listo',
    status: 'Trato hecho',
    detail: 'El comprador confirma con un botón y la plata llega al vendedor al instante.',
    symbol: '✓',
    money: 2,
    asset: 0,
  },
];

const nodes = ['Comprador', 'Closeby', 'Vendedor'];
const STEP_MS = 4200;

export default function DealPreview() {
  const [selected, setSelected] = useState(0);
  // The loop runs on its own until someone takes over: hovering or tabbing in holds it,
  // and choosing a step stops it for good, because yanking the card away from a person
  // who is reading it is worse than a demo that stopped.
  const [held, setHeld] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [still, setStill] = useState(true);

  const content = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const flow = useRef<HTMLDivElement>(null);
  const money = useRef<HTMLDivElement>(null);
  const asset = useRef<HTMLDivElement>(null);
  const width = useRef(0);
  const [measured, setMeasured] = useState(0);

  const step = steps[selected];
  const looping = !still && !held && !pinned;

  const choose = useCallback((index: number) => {
    setPinned(true);
    setSelected(index);
  }, []);

  // Someone who asked for less motion gets no carousel moving under them.
  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const read = () => setStill(query.matches);
    read();
    query.addEventListener('change', read);
    return () => query.removeEventListener('change', read);
  }, []);

  useEffect(() => {
    if (!looping) return;
    const timer = setTimeout(() => setSelected((current) => (current + 1) % steps.length), STEP_MS);
    return () => clearTimeout(timer);
  }, [looping, selected]);

  // The chips travel in pixels, so a resized card has to re-measure. Width only: the
  // height changes while the status text reflows, and that must not restart the step.
  useEffect(() => {
    const rail = flow.current;
    if (!rail) return;
    const observer = new ResizeObserver(() => {
      if (rail.clientWidth === width.current) return;
      width.current = rail.clientWidth;
      setMeasured(rail.clientWidth);
    });
    observer.observe(rail);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const motion = gsap.matchMedia();
    motion.add('(prefers-reduced-motion: no-preference)', () => {
      gsap.timeline({ defaults: { ease: 'power3.out' } })
        .from('[data-intro-line]', { y: 22, opacity: 0, duration: 0.65, stagger: 0.09 })
        .from('[data-intro-copy]', { y: 12, opacity: 0, duration: 0.45, stagger: 0.07 }, '-=0.43')
        .from('.preview', { y: 22, opacity: 0, duration: 0.7 }, 0.15);
    });

    motion.add('(prefers-reduced-motion: no-preference) and (hover: hover) and (pointer: fine)', () => {
      const surface = stage.current;
      const object = flow.current;
      if (!surface || !object) return;

      // Gentler than a decorative tilt: this layer now carries the explanation, and a
      // diagram leaning 30 degrees is harder to read, not more alive.
      const tiltX = gsap.quickTo(object, 'rotationX', { duration: 0.65, ease: 'power3.out' });
      const tiltY = gsap.quickTo(object, 'rotationY', { duration: 0.65, ease: 'power3.out' });

      function follow(event: PointerEvent) {
        const bounds = event.currentTarget instanceof HTMLElement
          ? event.currentTarget.getBoundingClientRect()
          : null;
        if (!bounds) return;
        tiltX((0.5 - (event.clientY - bounds.top) / bounds.height) * 9);
        tiltY(((event.clientX - bounds.left) / bounds.width - 0.5) * 13);
      }

      function reset() {
        tiltX(0);
        tiltY(0);
      }

      surface.addEventListener('pointermove', follow);
      surface.addEventListener('pointerleave', reset);
      return () => {
        surface.removeEventListener('pointermove', follow);
        surface.removeEventListener('pointerleave', reset);
      };
    });

    return () => motion.revert();
  }, []);

  // One timeline per step. Each chip is told where it comes from, so looping back to the
  // first step never reads as the money sliding backwards out of the seller's hands.
  useLayoutEffect(() => {
    const rail = flow.current;
    const bill = money.current;
    const goods = asset.current;
    if (!rail || !bill || !goods) return;

    const hop = rail.clientWidth / 3;
    const at = (node: number) => hop * (node + 0.5);
    const previous = steps[(selected + steps.length - 1) % steps.length];

    const motion = gsap.matchMedia();
    motion.add('(prefers-reduced-motion: no-preference)', () => {
      const travel = gsap.timeline({ defaults: { duration: 0.95, ease: 'power3.inOut' } });
      travel
        .fromTo(bill, { x: at(previous.money), xPercent: -50, yPercent: -50 }, { x: at(step.money) }, 0)
        .fromTo(goods, { x: at(previous.asset), xPercent: -50, yPercent: -50 }, { x: at(step.asset) }, 0);

      // The asset has nothing to show until it leaves Closeby for the first time.
      if (selected === 0) travel.fromTo(bill, { opacity: 0, scale: 0.72 }, { opacity: 1, scale: 1, duration: 0.5, ease: 'back.out(2)' }, 0);
      return () => travel.kill();
    });

    motion.add('(prefers-reduced-motion: reduce)', () => {
      gsap.set(bill, { x: at(step.money), xPercent: -50, yPercent: -50, opacity: 1, scale: 1 });
      gsap.set(goods, { x: at(step.asset), xPercent: -50, yPercent: -50 });
    });

    return () => motion.revert();
  }, [selected, step.money, step.asset, measured]);

  useLayoutEffect(() => {
    if (!content.current) return;
    const motion = gsap.matchMedia();
    motion.add('(prefers-reduced-motion: no-preference)', () => {
      gsap.fromTo(content.current, { y: 7, opacity: 0.45 }, {
        y: 0, opacity: 1, duration: 0.32, ease: 'power2.out', clearProps: 'transform,opacity',
      });
    });
    return () => motion.revert();
  }, [selected]);

  return (
    <section
      className="preview"
      id="demo"
      tabIndex={-1}
      aria-labelledby="demo-title"
      onPointerEnter={() => setHeld(true)}
      onPointerLeave={() => setHeld(false)}
      onFocusCapture={() => setHeld(true)}
      onBlurCapture={() => setHeld(false)}
    >
      <div className="preview-stage" data-step={selected} ref={stage}>
        <div className="preview-bar">
          <h2 id="demo-title">Simulación del trato</h2>
          <span>Sin plata real</span>
        </div>

        <div className="flow" ref={flow} aria-hidden="true">
          <div className="flow-chip flow-chip-money" ref={money}>$45.000</div>

          <div className="flow-nodes" data-step={selected}>
            {nodes.map((name, index) => (
              <div
                key={name}
                className="flow-node"
                data-active={index === step.money || index === step.asset}
              >
                <span className="flow-dot" />
                <small>{name}</small>
              </div>
            ))}
          </div>

          <div className="flow-chip flow-chip-asset" ref={asset}>
            <Image src="/demo-headphones.webp" alt="" width={26} height={26} />
          </div>
        </div>
      </div>

      <div className="preview-body">
        <div className="preview-item">
          <Image src="/demo-headphones.webp" alt="" width={42} height={42} />
          <strong>Beat trap con licencia</strong>
          <span>$45.000</span>
        </div>
        <div className="preview-status" aria-live={pinned ? 'polite' : 'off'} ref={content}>
          <span className="status-symbol" aria-hidden="true">{step.symbol}</span>
          <div>
            <strong>{step.status}</strong>
            <p>{step.detail}</p>
          </div>
        </div>
        <div className="step-controls" role="group" aria-label="Etapas del trato de ejemplo">
          {steps.map(({ label }, index) => (
            <button key={label} type="button" aria-pressed={index === selected} onClick={() => choose(index)}>
              {label}
              {index === selected && !pinned && !still && (
                <span
                  key={selected}
                  className="step-progress"
                  style={{ animationDuration: `${STEP_MS}ms`, animationPlayState: held ? 'paused' : 'running' }}
                />
              )}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
