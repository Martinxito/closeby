'use client';

/**
 * Whether the thing being sold already exists. Closeby also sells work made to order
 * (a beat, a drawing), so "a pedido" is the default: the seller publishes, the buyer
 * pays, and only then is there an asset to upload.
 *
 * Rendered as one full-width rectangle with a panel that slides to the chosen side,
 * so the state reads at a glance instead of as two look-alike buttons.
 */
export type Readiness = 'on-demand' | 'ready';

export function AssetReadiness({
  value,
  onChange,
  disabled,
}: {
  value: Readiness;
  onChange: (next: Readiness) => void;
  disabled?: boolean;
}) {
  return (
    <div className="field">
      <span id="readiness-label">¿El activo ya existe?</span>
      <div className="readiness" data-state={value} role="radiogroup" aria-labelledby="readiness-label">
        <button
          type="button"
          role="radio"
          aria-checked={value === 'on-demand'}
          disabled={disabled}
          onClick={() => onChange('on-demand')}
        >
          <strong>A pedido</strong>
          <span>Lo creo cuando me paguen</span>
        </button>
        <button
          type="button"
          role="radio"
          aria-checked={value === 'ready'}
          disabled={disabled}
          onClick={() => onChange('ready')}
        >
          <strong>Ya está listo</strong>
          <span>Lo subo ahora</span>
        </button>
      </div>
    </div>
  );
}
