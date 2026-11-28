-- Closeby: digital assets sold to order (docs/on-demand-proposal.md).
-- Run after 0006 in Supabase → SQL Editor (project "closeby").
--
-- Access model is unchanged (docs/decisions/0001): only the Next.js server, with the
-- secret key, touches this table.

-- 0003 required every digital deal to name its file. That is right for something that
-- already exists, but Closeby also sells work made to order: the seller publishes, the
-- buyer pays, and the asset arrives afterwards. Such a deal starts with no file at all.
--
-- The invariant that still holds is "both or neither": a row may not carry a hash
-- without the file it belongs to, or a file nobody committed a hash for.
alter table public.deals drop constraint if exists deals_digital_has_file;
alter table public.deals add constraint deals_digital_has_file
  check (
    kind <> 'digital'
    -- Delivered: the asset is there and its fingerprint is public.
    or (content_hash is not null and file_path is not null)
    -- Sold to order and not delivered yet.
    or (content_hash is null and file_path is null)
  );

-- Guard rail for the delivery step (app/vender/[dealId]/deliver-actions.ts). That action
-- only ever fills an empty row, so an asset the buyer already saw cannot be swapped for
-- another one. This enforces the same rule in the database, where it cannot be skipped.
create or replace function public.deals_asset_is_final() returns trigger
language plpgsql
as $$
begin
  if old.content_hash is not null and new.content_hash is distinct from old.content_hash then
    raise exception 'The asset of deal % was already delivered and cannot be replaced', old.deal_id;
  end if;
  if old.file_path is not null and new.file_path is distinct from old.file_path then
    raise exception 'The asset of deal % was already delivered and cannot be replaced', old.deal_id;
  end if;
  return new;
end;
$$;

drop trigger if exists deals_asset_is_final on public.deals;
create trigger deals_asset_is_final
  before update on public.deals
  for each row
  execute function public.deals_asset_is_final();
