// Browser-side upload helpers, shared by publishing a sale and delivering an on-demand
// asset. Both compute the file's fingerprint here and send the bytes straight to storage.
import { UserError } from './user-error';

export async function sha256Hex(file: File): Promise<string> {
  // crypto.subtle only exists on HTTPS or localhost: test from a phone on the Vercel URL.
  if (!globalThis.crypto?.subtle) {
    throw new UserError('Abre Closeby desde su dirección segura (https) para publicar.');
  }
  const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function upload(url: string, file: File): Promise<void> {
  const response = await fetch(url, {
    method: 'PUT',
    headers: { 'Content-Type': file.type || 'application/octet-stream' },
    body: file,
  });
  if (!response.ok) throw new UserError('No pudimos subir el activo digital. Revisa tu conexión e intenta de nuevo.');
}
