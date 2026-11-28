// The public preview, made from the asset itself (docs/decisions/0007-generated-previews.md).
//
// The seller used to upload a sample by hand. Now the browser builds it from the file they
// are already selling: the picture is dropped to two thirds of its size with nearest
// neighbour, which keeps every shape readable while throwing away the detail that makes a
// file worth stealing, and the Closeby mark is burned into the image, the sound, or both.
// Audio and video are cut to the first seconds, so a preview is never the whole thing.
//
// This runs in the browser because that is where the file already is: assets go straight
// from here to storage (lib/storage.ts), since Vercel functions reject bodies over 4.5 MB.
// The server still refuses a preview whose hash equals the asset's (app/vender/actions.ts),
// which is the part that actually needs to be trusted.

import { UserError } from './user-error';

/** How much of the original survives. Two thirds: recognisable, not reusable. */
export const PREVIEW_SCALE = 2 / 3;
/** How much of a sound or a video the preview shows. */
export const PREVIEW_SECONDS = 15;

const MARK_IMAGE = '/preview/closeby-mark.png';
const MARK_AUDIO = '/preview/closeby-mark.wav';

/** The mark is laid over the sound this often, so no clean stretch is long enough to use. */
export const MARK_EVERY_SECS = 6;
const MARK_FIRST_AT_SECS = 1.5;
const MARK_GAIN = 0.55;

const RATE = 44100;
const MAX_PREVIEW_BYTES = 9 * 1024 * 1024; // the server's limit is 10 MB

export type PreviewKind = 'image' | 'audio' | 'video';

/** What we can make a preview of. Everything else (pdf, zip, psd) is sold without one. */
export function previewKind(type: string): PreviewKind | null {
  if (type.startsWith('image/')) return 'image';
  if (type.startsWith('audio/')) return 'audio';
  if (type.startsWith('video/')) return 'video';
  return null;
}

/**
 * Builds the preview, or returns null when this file cannot have one. Never throws: a
 * missing preview is a worse sale, not a failed one.
 */
export async function buildPreview(file: File): Promise<File | null> {
  const kind = previewKind(file.type);
  if (!kind) return null;
  try {
    if (kind === 'image') return await imagePreview(file);
    if (kind === 'audio') return await audioPreview(file);
    return await videoPreview(file);
  } catch (error) {
    console.error('No pudimos generar la vista previa', error);
    // A video that will not play or record still gives us a frame to show.
    if (kind === 'video') return await videoFrame(file).catch(() => null);
    return null;
  }
}

// ---------------------------------------------------------------------------
// Image
// ---------------------------------------------------------------------------

async function imagePreview(file: File): Promise<File> {
  const source = await createImageBitmap(file);
  const canvas = shrunk(source.width, source.height);
  const ctx = pixelContext(canvas);
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  source.close();
  await burnMark(ctx, canvas.width, canvas.height);
  return encodeImage(canvas, file.name, file.type === 'image/png');
}

/** Two thirds of the original, never smaller than one pixel. */
function shrunk(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * PREVIEW_SCALE));
  canvas.height = Math.max(1, Math.round(height * PREVIEW_SCALE));
  return canvas;
}

/** Nearest neighbour: no blending, so the loss of detail is visible rather than hidden. */
function pixelContext(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new UserError('Tu navegador no pudo preparar la vista previa.');
  ctx.imageSmoothingEnabled = false;
  return ctx;
}

let markImage: Promise<HTMLImageElement> | null = null;

function loadMarkImage(): Promise<HTMLImageElement> {
  markImage ??= new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`Could not load ${MARK_IMAGE}`));
    image.src = MARK_IMAGE;
  });
  return markImage;
}

/** Lays the Closeby mark across the middle. The file itself already carries transparency. */
function drawMark(ctx: CanvasRenderingContext2D, width: number, height: number, mark: HTMLImageElement): void {
  const drawn = Math.min(width * 0.62, (height * 0.62 * mark.width) / mark.height);
  const scaled = { width: drawn, height: (drawn * mark.height) / mark.width };
  ctx.save();
  ctx.imageSmoothingEnabled = true; // the mark should read cleanly; the asset is what degrades
  ctx.globalAlpha = 0.92;
  // Keeps the mark legible over a picture that happens to share its colours.
  ctx.shadowColor = 'rgba(20, 22, 48, 0.28)';
  ctx.shadowBlur = Math.max(2, drawn * 0.02);
  ctx.drawImage(mark, (width - scaled.width) / 2, (height - scaled.height) / 2, scaled.width, scaled.height);
  ctx.restore();
}

async function burnMark(ctx: CanvasRenderingContext2D, width: number, height: number): Promise<void> {
  drawMark(ctx, width, height, await loadMarkImage());
}

async function encodeImage(canvas: HTMLCanvasElement, sourceName: string, keepAlpha: boolean): Promise<File> {
  let blob = await toBlob(canvas, keepAlpha ? 'image/png' : 'image/jpeg', 0.82);
  // A big PNG can outgrow the preview limit on its own; a photo never needs to be one.
  if (blob.size > MAX_PREVIEW_BYTES) blob = await toBlob(canvas, 'image/jpeg', 0.72);
  return named(blob, sourceName, blob.type === 'image/png' ? 'png' : 'jpg');
}

function toBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error(`Could not encode ${type}`))), type, quality);
  });
}

// ---------------------------------------------------------------------------
// Audio
// ---------------------------------------------------------------------------

async function audioPreview(file: File): Promise<File> {
  const decoder = new OfflineAudioContext(1, 1, RATE);
  const [sound, mark] = await Promise.all([decodeFile(decoder, file), decodeUrl(decoder, MARK_AUDIO)]);

  const seconds = Math.min(PREVIEW_SECONDS, sound.duration);
  const channels = Math.min(2, sound.numberOfChannels);
  const stage = new OfflineAudioContext(channels, Math.max(1, Math.ceil(seconds * RATE)), RATE);

  const track = stage.createBufferSource();
  track.buffer = sound;
  track.connect(stage.destination);
  track.start(0);

  for (const at of markTimes(seconds)) {
    const voice = stage.createBufferSource();
    voice.buffer = mark;
    const level = stage.createGain();
    level.gain.value = MARK_GAIN;
    voice.connect(level).connect(stage.destination);
    voice.start(at);
  }

  const rendered = await stage.startRendering();
  const tracks = Array.from({ length: Math.min(2, rendered.numberOfChannels) }, (_, i) => rendered.getChannelData(i));
  return named(encodeWav(tracks, rendered.sampleRate), file.name, 'wav');
}

/** When the mark lands. Exported so the spacing can be checked without a browser. */
export function markTimes(seconds: number): number[] {
  const times: number[] = [];
  for (let at = MARK_FIRST_AT_SECS; at < seconds; at += MARK_EVERY_SECS) times.push(at);
  // A clip too short for the first mark still gets one, at the very start.
  return times.length ? times : [0];
}

async function decodeFile(ctx: BaseAudioContext, file: File): Promise<AudioBuffer> {
  return ctx.decodeAudioData(await file.arrayBuffer());
}

async function decodeUrl(ctx: BaseAudioContext, url: string): Promise<AudioBuffer> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Could not load ${url}`);
  return ctx.decodeAudioData(await response.arrayBuffer());
}

/**
 * 16-bit PCM WAV: every browser can play it and no encoder is needed. Takes plain sample
 * arrays rather than an AudioBuffer so the header can be checked outside a browser
 * (./preview.test.ts) — a wrong byte here makes a file that simply refuses to play.
 */
export function encodeWav(tracks: Float32Array[], sampleRate: number): Blob {
  const channels = tracks.length;
  const frames = tracks[0]?.length ?? 0;
  const data = new DataView(new ArrayBuffer(44 + frames * channels * 2));

  const text = (at: number, value: string) => {
    for (let i = 0; i < value.length; i++) data.setUint8(at + i, value.charCodeAt(i));
  };
  text(0, 'RIFF');
  data.setUint32(4, 36 + frames * channels * 2, true);
  text(8, 'WAVEfmt ');
  data.setUint32(16, 16, true); // size of this block
  data.setUint16(20, 1, true); // uncompressed PCM
  data.setUint16(22, channels, true);
  data.setUint32(24, sampleRate, true);
  data.setUint32(28, sampleRate * channels * 2, true);
  data.setUint16(32, channels * 2, true);
  data.setUint16(34, 16, true);
  text(36, 'data');
  data.setUint32(40, frames * channels * 2, true);

  let at = 44;
  for (let frame = 0; frame < frames; frame++) {
    for (const track of tracks) {
      // Mixing the mark in can push a loud passage past the limit: clip instead of wrapping.
      const sample = Math.max(-1, Math.min(1, track[frame]));
      data.setInt16(at, sample * 0x7fff, true);
      at += 2;
    }
  }
  return new Blob([data.buffer], { type: 'audio/wav' });
}

// ---------------------------------------------------------------------------
// Video: the picture loses detail and gains the mark, the sound gains it too
// ---------------------------------------------------------------------------

const RECORDER_TYPES = ['video/mp4;codecs=avc1,mp4a.40.2', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];

async function videoPreview(file: File): Promise<File> {
  const url = URL.createObjectURL(file);
  const audio = new AudioContext({ sampleRate: RATE });
  try {
    const video = await loadVideo(url);
    const seconds = Math.min(PREVIEW_SECONDS, Number.isFinite(video.duration) ? video.duration : PREVIEW_SECONDS);
    const canvas = shrunk(video.videoWidth, video.videoHeight);
    const ctx = pixelContext(canvas);
    const mark = await loadMarkImage();

    // The video's own sound and the mark meet here, and go nowhere near the speakers.
    const mixed = audio.createMediaStreamDestination();
    audio.createMediaElementSource(video).connect(mixed);
    const markBuffer = await decodeUrl(audio, MARK_AUDIO);

    const stream = canvas.captureStream(30);
    for (const track of mixed.stream.getAudioTracks()) stream.addTrack(track);

    const mimeType = RECORDER_TYPES.find((type) => MediaRecorder.isTypeSupported(type));
    if (!mimeType) throw new Error('No supported recorder type');
    const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 1_500_000 });
    const parts: Blob[] = [];
    recorder.ondataavailable = (event) => {
      if (event.data.size) parts.push(event.data);
    };
    const recorded = new Promise<void>((resolve) => {
      recorder.onstop = () => resolve();
    });

    recorder.start();
    for (const at of markTimes(seconds)) {
      const voice = audio.createBufferSource();
      voice.buffer = markBuffer;
      const level = audio.createGain();
      level.gain.value = MARK_GAIN;
      voice.connect(level).connect(mixed);
      voice.start(audio.currentTime + at);
    }

    await video.play();
    await drawUntil(video, ctx, canvas, mark, seconds);

    video.pause();
    recorder.stop();
    await recorded;

    // Keep the plain type: storage matches it against the bucket's list, codecs and all.
    const base = mimeType.split(';')[0];
    return named(new Blob(parts, { type: base }), file.name, base === 'video/mp4' ? 'mp4' : 'webm');
  } finally {
    URL.revokeObjectURL(url);
    void audio.close();
  }
}

/** Copies frames across until the clip runs out, shrinking and stamping each one. */
function drawUntil(
  video: HTMLVideoElement,
  ctx: CanvasRenderingContext2D,
  canvas: HTMLCanvasElement,
  mark: HTMLImageElement,
  seconds: number,
): Promise<void> {
  return new Promise((resolve) => {
    const frame = () => {
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      drawMark(ctx, canvas.width, canvas.height, mark);
      if (video.ended || video.currentTime >= seconds) {
        resolve();
        return;
      }
      next(frame);
    };
    const next = (run: () => void) => {
      const withFrames = video as HTMLVideoElement & { requestVideoFrameCallback?: (cb: () => void) => number };
      if (withFrames.requestVideoFrameCallback) withFrames.requestVideoFrameCallback(run);
      else requestAnimationFrame(run);
    };
    next(frame);
  });
}

/** When recording is not possible, one stamped frame still shows what is being sold. */
async function videoFrame(file: File): Promise<File> {
  const url = URL.createObjectURL(file);
  try {
    const video = await loadVideo(url);
    await seek(video, Math.min(1, (video.duration || 2) / 2));
    const canvas = shrunk(video.videoWidth, video.videoHeight);
    const ctx = pixelContext(canvas);
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    await burnMark(ctx, canvas.width, canvas.height);
    return encodeImage(canvas, file.name, false);
  } finally {
    URL.revokeObjectURL(url);
  }
}

function loadVideo(url: string): Promise<HTMLVideoElement> {
  return new Promise((resolve, reject) => {
    const video = document.createElement('video');
    video.preload = 'auto';
    video.playsInline = true;
    video.onloadeddata = () => resolve(video);
    video.onerror = () => reject(new Error('Could not read the video'));
    video.src = url;
  });
}

function seek(video: HTMLVideoElement, to: number): Promise<void> {
  return new Promise((resolve, reject) => {
    video.onseeked = () => resolve();
    video.onerror = () => reject(new Error('Could not seek the video'));
    video.currentTime = to;
  });
}

// ---------------------------------------------------------------------------

/** "beat-final.wav" → "beat-final-vista-previa.wav", so the two never look alike. */
function named(blob: Blob, sourceName: string, extension: string): File {
  const base = sourceName.replace(/\.[^.]+$/, '') || 'archivo';
  return new File([blob], `${base}-vista-previa.${extension}`, { type: blob.type });
}
