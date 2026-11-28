'use client';

import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { sendEscrowAction } from '@/lib/escrow/client';
import { EscrowError } from '@/lib/escrow/types';
import { clpToUsdcUnits, formatClp, formatFileSize } from '@/lib/format';
import { PREVIEW_SECONDS, buildPreview, previewKind } from '@/lib/preview';
import { sha256Hex, upload } from '@/lib/upload';
import { useWallet } from '@/lib/wallet';
import { prepareSale, publishSale } from './actions';
import { AssetReadiness, type Readiness } from './asset-readiness';
import { UserError, friendlyMessage } from '@/lib/user-error';

type Step = 'idle' | 'preview' | 'uploading' | 'reserving' | 'publishing';

const STEP_LABEL: Record<Step, string> = {
  idle: 'Publicar venta',
  preview: 'Preparando la vista previa…',
  uploading: 'Subiendo tu activo digital…',
  reserving: 'Creando tu venta protegida…',
  publishing: 'Publicando…',
};

export function SellForm() {
  const wallet = useWallet();
  const router = useRouter();
  const [readiness, setReadiness] = useState<Readiness>('on-demand');
  const [file, setFile] = useState<File | null>(null);
  const [price, setPrice] = useState('');
  const [step, setStep] = useState<Step>('idle');
  const [error, setError] = useState<string | null>(null);

  const priceClp = Number(price.replace(/\D/g, ''));
  const busy = step !== 'idle';

  // The login provider takes a few seconds to start (Privy): say so instead of a blank gap.
  if (!wallet.ready) return <p className="muted" aria-live="polite">Cargando…</p>;

  if (!wallet.address) {
    return (
      <section className="card">
        <p>Entra para publicar tu venta. Te avisamos cuando alguien compre.</p>
        <button type="button" className="button button-primary" onClick={() => wallet.login()}>
          Entrar
        </button>
      </section>
    );
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file || !wallet.address) return;
    const form = new FormData(event.currentTarget);
    setError(null);

    try {
      // 0. The preview is made from the asset itself: two thirds of its size with nearest
      //    neighbour, the Closeby mark burned in, and only the first seconds of a sound or a
      //    video. Nothing to upload by hand, and nothing that can be the whole file.
      setStep('preview');
      const contentHashPromise = sha256Hex(file);
      const preview = await buildPreview(file);

      // 1. Deal ID and one-time upload links.
      setStep('uploading');
      const prepared = await prepareSale({
        file: { name: file.name, size: file.size },
        preview: preview ? { name: preview.name, size: preview.size, type: preview.type } : null,
      });
      if (!prepared.ok) throw new UserError(prepared.error);

      // 2. Upload straight to storage (the file's hash is already being computed above).
      const [contentHash] = await Promise.all([
        contentHashPromise,
        upload(prepared.file.uploadUrl, file),
        preview && prepared.preview ? upload(prepared.preview.uploadUrl, preview) : null,
      ]);

      // 3. The seller creates the escrow order with the price and the file's fingerprint.
      setStep('reserving');
      await sendEscrowAction(
        { type: 'create_order', dealId: prepared.dealId, amount: clpToUsdcUnits(priceClp), kind: 'digital', contentHash },
        wallet,
      );

      // 4. The server re-checks storage and the order, then saves the deal.
      setStep('publishing');
      const published = await publishSale({
        dealId: prepared.dealId,
        accessToken: await wallet.getAccessToken(),
        title: String(form.get('title') ?? ''),
        description: String(form.get('description') ?? ''),
        priceClp,
        filePath: prepared.file.path,
        fileName: file.name,
        fileSize: file.size,
        fileType: file.type,
        contentHash,
        previewPath: prepared.preview?.path ?? null,
      });
      if (!published.ok) throw new UserError(published.error);

      router.push(`/vender/${published.dealId}`);
    } catch (err) {
      setError(err instanceof EscrowError ? 'No pudimos crear tu venta protegida. Intenta de nuevo.' : friendlyMessage(err));
      setStep('idle');
    }
  }

  return (
    <form className="stack" onSubmit={onSubmit}>
      <label className="field">
        <span>¿Qué vendes?</span>
        <input name="title" required maxLength={120} placeholder="Ej: Beat trap 140 BPM con licencia" disabled={busy} />
      </label>

      <label className="field">
        <span>Descripción</span>
        <textarea name="description" rows={4} maxLength={2000} placeholder="Qué incluye, formato, para qué sirve" disabled={busy} />
      </label>

      <label className="field">
        <span>Precio</span>
        <input
          inputMode="numeric"
          required
          placeholder="$15.000"
          value={price && priceClp ? formatClp(priceClp) : price}
          onChange={(e) => setPrice(e.target.value)}
          disabled={busy}
        />
      </label>

      <AssetReadiness
        value={readiness}
        onChange={(next) => {
          setReadiness(next);
          if (next === 'on-demand') setFile(null);
        }}
        disabled={busy}
      />

      {readiness === 'ready' ? (
        <label className="field">
          <span>Activo digital que vendes</span>
          <input type="file" required onChange={(e) => setFile(e.target.files?.[0] ?? null)} disabled={busy} />
          <small>
            {file ? `${file.name} · ${formatFileSize(file.size)}` : 'Hasta 50 MB. El comprador lo recibe solo después de pagar.'}
          </small>
          {file && <small className="muted">{previewNote(file)}</small>}
        </label>
      ) : (
        <p className="notice">
          Publicas ahora y el comprador paga antes de que empieces. Subes el activo cuando esté listo.{' '}
          <strong>Todavía no está disponible.</strong>
        </p>
      )}

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      <button className="button button-primary" type="submit" disabled={busy || !file || priceClp < 1000}>
        {STEP_LABEL[step]}
      </button>
      <small className="muted">Te pagamos cuando el comprador confirma.</small>
    </form>
  );
}

/** What we will show to anyone who opens the link, so there are no surprises later. */
function previewNote(file: File): string {
  switch (previewKind(file.type)) {
    case 'image':
      return 'Mostramos una vista previa con menos detalle y nuestro logo encima. El original solo lo recibe quien paga.';
    case 'audio':
      return `Mostramos los primeros ${PREVIEW_SECONDS} segundos con nuestro sonido encima. El original solo lo recibe quien paga.`;
    case 'video':
      return `Mostramos los primeros ${PREVIEW_SECONDS} segundos, con menos detalle, nuestro logo y nuestro sonido encima. El original solo lo recibe quien paga.`;
    default:
      return 'Este tipo de archivo se publica sin vista previa: el comprador decide por el título y la descripción.';
  }
}
