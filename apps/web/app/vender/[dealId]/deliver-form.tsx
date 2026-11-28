'use client';

import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { formatFileSize } from '@/lib/format';
import { sha256Hex, upload } from '@/lib/upload';
import { UserError, friendlyMessage } from '@/lib/user-error';
import { useWallet } from '@/lib/wallet';
import { completeDelivery, prepareDelivery } from './deliver-actions';

type Step = 'idle' | 'uploading' | 'saving';

const STEP_LABEL: Record<Step, string> = {
  idle: 'Entregar el encargo',
  uploading: 'Subiendo tu activo digital…',
  saving: 'Guardando la entrega…',
};

/** The seller uploads the finished work of an on-demand sale, once the buyer has paid. */
export function DeliverForm({ dealId }: { dealId: string }) {
  const wallet = useWallet();
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [step, setStep] = useState<Step>('idle');
  const [error, setError] = useState<string | null>(null);

  const busy = step !== 'idle';

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file) return;
    setError(null);

    try {
      setStep('uploading');
      const contentHashPromise = sha256Hex(file);

      const prepared = await prepareDelivery({
        dealId,
        accessToken: await wallet.getAccessToken(),
        file: { name: file.name, size: file.size },
      });
      if (!prepared.ok) throw new UserError(prepared.error);

      const [contentHash] = await Promise.all([contentHashPromise, upload(prepared.file.uploadUrl, file)]);

      setStep('saving');
      const done = await completeDelivery({
        dealId,
        accessToken: await wallet.getAccessToken(),
        filePath: prepared.file.path,
        fileName: file.name,
        fileSize: file.size,
        fileType: file.type,
        contentHash,
      });
      if (!done.ok) throw new UserError(done.error);

      router.refresh();
    } catch (err) {
      setError(friendlyMessage(err));
      setStep('idle');
    }
  }

  return (
    <form className="card stack" onSubmit={onSubmit}>
      <div>
        <strong>Sube el encargo terminado</strong>
        <p className="muted">El comprador ya pagó. Sube el activo y lo revisa antes de cerrar el trato.</p>
      </div>

      <label className="field">
        <span>Activo digital terminado</span>
        <input type="file" required onChange={(e) => setFile(e.target.files?.[0] ?? null)} disabled={busy} />
        <small>{file ? `${file.name} · ${formatFileSize(file.size)}` : 'Hasta 50 MB. Una vez entregado no se reemplaza.'}</small>
      </label>

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      <button className="button button-primary" type="submit" disabled={busy || !file}>
        {STEP_LABEL[step]}
      </button>
    </form>
  );
}
