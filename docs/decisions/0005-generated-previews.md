# 0005: The preview is made from the asset, not uploaded by the seller

- **Status:** Accepted, 28 Nov 2026.
- **Decided by:** Alex.
- **Refines:** [0002](0002-digital-goods-primary.md) point 3, which already promised a watermarked preview. This says who makes it and how.

## Context

Publishing asked for two files: the asset, and a preview the seller had to prepare and upload
by hand. That is work most sellers will not do, and when they do it is the moment where the
whole protection fails: the easiest sample to upload is the file itself. The form had to
explain the danger ("sube solo una muestra, nunca el activo completo"), and the server had to
catch the mistake afterwards by comparing hashes and refusing the sale.

A field that asks the user not to shoot themselves is a field in the wrong place.

## Decision

1. **The preview field is gone.** Closeby builds the preview out of the asset being sold.
2. **Pictures lose two thirds of their detail, by nearest neighbour.** Shapes, composition and
   colour survive; the detail that makes a file worth paying for does not. Nearest neighbour
   on purpose: the loss should be visible, not disguised as a soft resize.
3. **The Closeby mark is burned in** — into the picture, into the sound, or both for a video,
   where the mark is laid over the audio every few seconds.
4. **Sound and video show the first 15 seconds only.** A preview is never the whole thing.
5. **It is built in the browser**, which is where the file already is.
6. Files we cannot read (pdf, zip, psd) are published with no preview rather than a bad one.

## Why

- Rule 1 removes the failure mode instead of warning about it.
- Rules 2 to 4 are what let the buyer judge before paying, which is the point of a preview,
  without handing them something they can use instead of buying.
- Rule 5 follows from where the bytes are. Assets go straight from the browser to storage
  because Vercel functions reject bodies over 4.5 MB ([lib/storage.ts](../../apps/web/lib/storage.ts)),
  so the server never sees them. Doing it server-side would mean downloading up to 50 MB back
  out of storage and running ffmpeg inside a function, for a step whose only beneficiary is
  the seller: nobody gains by weakening their own preview.
- The server still refuses a preview whose SHA-256 equals the asset's. That check is the one
  that has to be trusted, and it stays where it cannot be edited by the browser.

## Consequences

- The bucket accepts a different set of types: a wav for sound, and webm for video on browsers
  whose recorder cannot write mp4 (Chrome today writes webm, Safari writes mp4).
  [Migration 0006](../../supabase/migrations/0006_generated_previews.sql) is what enforces it.
- Video is recorded through `MediaRecorder` as it plays, so making the preview takes as long as
  the preview lasts: 15 seconds. If playing or recording fails, one stamped frame is used
  instead, which is still enough to show what is for sale.
- The watermark lives in [`apps/web/public/preview/`](../../apps/web/public/preview). Replacing
  those two files changes every preview made from then on; previews already published keep the
  old mark.
- On-demand sales are unaffected: the asset arrives after the buyer has already paid, so there
  is nobody left to show a preview to.
