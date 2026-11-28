'use client';

import { useState } from 'react';
import { PhysicalSellForm } from './physical-sell-form';
import { SellForm } from './sell-form';

export type SaleKind = 'digital' | 'physical';

/** "¿Qué vendes?": a digital asset (primary) or an in-person meeting. */
export function SaleKindChooser({ initialKind = 'digital' }: { initialKind?: SaleKind }) {
  const [kind, setKind] = useState<SaleKind>(initialKind);
  return (
    <div className="stack">
      <div className="segmented" role="tablist" aria-label="Tipo de venta">
        <button type="button" role="tab" aria-selected={kind === 'digital'} onClick={() => setKind('digital')}>
          Activo digital
        </button>
        <button type="button" role="tab" aria-selected={kind === 'physical'} onClick={() => setKind('physical')}>
          Junta presencial
        </button>
      </div>
      {kind === 'digital' ? <SellForm /> : <PhysicalSellForm />}
    </div>
  );
}
