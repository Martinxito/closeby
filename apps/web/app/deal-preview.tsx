'use client';

import gsap from 'gsap';
import Image from 'next/image';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { HomeCopy } from '@/lib/i18n';

// The three beats of an in-person sale (docs/in-person-proposal.md and decision 0006),
// told as movement. Only the money is ever held: the product stays with the seller the
// whole time, which is why the last beat is a single simultaneous exchange rather than
// two separate handovers.
//
// `money` and `item` are the node each chip rests on at the end of the step: 0 is the
// buyer, 1 is Closeby, 2 is the seller.
//
// `dwellMs` is how long a beat sits on screen before the loop moves on. The first two are
// steps on the way somewhere; the last one is the answer, so it holds far longer before
// starting over. A loop that snaps back the instant it arrives never lets anyone finish
// reading the thing it was built to show.
const steps = [
  {
    label: 'Pago',
    status: 'Plata reservada',
    detail: 'El comprador paga al reservar. La plata queda protegida y el vendedor todavía no la recibe.',
    symbol: '↳',
    money: 1,
    item: 2,
    active: [0, 1],
    hold: false,
    dwellMs: 5000,
  },
  {
    label: 'Acuerdo',
    status: 'Los dos aceptan',
    detail: 'Se juntan y los dos tocan Aceptar: cuando uno acepta, el otro tiene 5 segundos.',
    symbol: '⊙',
    money: 1,
    item: 2,
    active: [0, 2],
    hold: true,
    dwellMs: 5000,
  },
  {
    label: 'Listo',
    status: 'Trato hecho',
    detail: 'El producto pasa al comprador y la plata al vendedor, en el mismo momento.',
    symbol: '✓',
    money: 2,
    item: 0,
    active: [0, 2],
    hold: false,
    dwellMs: 15000,
  },
];


export default function DealPreview({ copy }: { copy: HomeCopy['preview'] }) {
  const nodes = copy.nodes;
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
  const item = useRef<HTMLDivElement>(null);
  const width = useRef(0);
  const [measured, setMeasured] = useState(0);

  const step = { ...steps[selected], ...copy.steps[selected] };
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

  // Each beat waits out its own dwell and then hands over to the next, wrapping at the end.
  useEffect(() => {
    if (!looping) return;
    const timer = setTimeout(() => setSelected((current) => (current + 1) % steps.length), steps[selected].dwellMs);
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

  // One timeline per beat. Each chip is told where it comes from, so looping back to the
  // first step never reads as the money sliding backwards out of the seller's hands.
  useLayoutEffect(() => {
    const rail = flow.current;
    const bill = money.current;
    const goods = item.current;
    if (!rail || !bill || !goods) return;

    const hop = rail.clientWidth / 3;
    const at = (node: number) => hop * (node + 0.5);
    const place = { xPercent: -50, yPercent: -50 };

    const motion = gsap.matchMedia();
    motion.add('(prefers-reduced-motion: no-preference)', () => {
      const travel = gsap.timeline({ defaults: { duration: 0.95, ease: 'power3.inOut' } });

      if (selected === 0) {
        // Top of the loop: everything snaps back into place and only the payment travels.
        travel
          .set(goods, { ...place, x: at(steps[0].item), opacity: 1, scale: 1 })
          .fromTo(
            bill,
            { ...place, x: at(0), opacity: 0, scale: 0.72 },
            { x: at(steps[0].money), opacity: 1, scale: 1, ease: 'back.out(1.5)' },
            0,
          );
      } else if (selected === 1) {
        // Nothing moves while they agree. That stillness is the point: the money is held
        // and the product is still in the seller's hands until both of them press. The
        // product recedes so it stops reading as a third button next to the two halves.
        travel
          .set(bill, { ...place, x: at(step.money) })
          .set(goods, { ...place, x: at(step.item) }, 0)
          .to(goods, { opacity: 0.6, scale: 0.88, duration: 0.35, ease: 'power2.out' }, 0);
      } else {
        // The moment the whole product exists for: both change hands at once.
        travel
          .set(goods, { opacity: 1, scale: 1 }, 0)
          .fromTo(bill, { ...place, x: at(steps[1].money) }, { x: at(step.money) }, 0)
          .fromTo(goods, { ...place, x: at(steps[1].item) }, { x: at(step.item) }, 0)
          .to([bill, goods], { scale: 1.07, duration: 0.17, yoyo: true, repeat: 1, ease: 'power2.out' }, 0.82);
      }

      return () => travel.kill();
    });

    motion.add('(prefers-reduced-motion: reduce)', () => {
      gsap.set(bill, { ...place, x: at(step.money), opacity: 1, scale: 1 });
      gsap.set(goods, { ...place, x: at(step.item), opacity: 1, scale: 1 });
    });

    return () => motion.revert();
  }, [selected, step.money, step.item, measured]);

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
          <h2 id="demo-title">{copy.title}</h2>
          <span>{copy.noMoney}</span>
        </div>

        <div className="flow" ref={flow} aria-hidden="true">
          <div className="flow-chip flow-chip-money" ref={money}>$45.000</div>

          <div className="flow-nodes" data-step={selected}>
            {nodes.map((name, index) => (
              <div key={name} className="flow-node" data-active={step.active.includes(index)}>
                <span className="flow-dot" />
                <small>{name}</small>
              </div>
            ))}
          </div>

          <div className="flow-chip flow-chip-item" ref={item}>
            <Image src="/demo-headphones.webp" alt="" width={26} height={26} />
          </div>

          {/* Both fills grow towards the centre: only the overlap closes the deal
              (docs/decisions/0004, rule 2). Keyed so the fill restarts on every pass. */}
          {step.hold && (
            <div className="flow-hold" key={selected}>
              <span className="flow-hold-side" data-side="left">
                <span className="flow-hold-fill" />
                <small>{copy.buyer}</small>
              </span>
              <span className="flow-hold-side" data-side="right">
                <span className="flow-hold-fill" />
                <small>{copy.seller}</small>
              </span>
            </div>
          )}
        </div>
      </div>

      <div className="preview-body">
        <div className="preview-item">
          <Image src="/demo-headphones.webp" alt="" width={42} height={42} />
          <strong>{copy.item}</strong>
          <span>$45.000</span>
        </div>
        <div className="preview-status" aria-live={pinned ? 'polite' : 'off'} ref={content}>
          <span className="status-symbol" aria-hidden="true">{step.symbol}</span>
          <div>
            <strong>{step.status}</strong>
            <p>{step.detail}</p>
          </div>
        </div>
        <div className="step-controls" role="group" aria-label={copy.stepsLabel}>
          {steps.map((_, index) => (
            <button key={index} type="button" aria-pressed={index === selected} onClick={() => choose(index)}>
              {copy.steps[index].label}
              {index === selected && !pinned && !still && (
                <span
                  key={selected}
                  className="step-progress"
                  style={{ animationDuration: `${step.dwellMs}ms`, animationPlayState: held ? 'paused' : 'running' }}
                />
              )}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
