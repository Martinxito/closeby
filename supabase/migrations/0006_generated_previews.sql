-- Closeby: previews are made from the asset, not uploaded by the seller
-- (docs/decisions/0005-generated-previews.md).
-- Run after 0005 in Supabase → SQL Editor (project "closeby").
--
-- The browser now builds the preview out of the file being sold: two thirds of the size with
-- nearest neighbour, the Closeby mark burned into the picture, the sound, or both, and the
-- first seconds only. That changes which types land in the bucket. It stops accepting what a
-- seller used to hand over (a pdf, an mp3, a webp) and starts accepting what we produce: a
-- wav for sound, and webm for video on the browsers whose recorder does not write mp4.
--
-- The bucket's list is the real gate: Storage rejects anything else whatever the app sends.

update storage.buckets
set allowed_mime_types = array['image/jpeg', 'image/png', 'audio/wav', 'video/mp4', 'video/webm']
where id = 'previews';
