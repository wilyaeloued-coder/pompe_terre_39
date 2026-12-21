-- توثيق غير تدميري لجدول مزامنة شحنات البطاطا.
-- هذا الملف لا يُنفّذ تلقائياً ولا يحذف أي بيانات.

create table if not exists public.shipment_sync (
  owner_id uuid not null,
  record_id text not null,
  record jsonb,
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  primary key (owner_id, record_id)
);

alter table public.shipment_sync enable row level security;

-- في حال إعادة إنشاء البيئة: احذف السياسات القديمة التي تحمل الأسماء نفسها فقط.
drop policy if exists shipment_sync_select_own on public.shipment_sync;
drop policy if exists shipment_sync_insert_own on public.shipment_sync;
drop policy if exists shipment_sync_update_own on public.shipment_sync;
drop policy if exists shipment_sync_delete_own on public.shipment_sync;

create policy shipment_sync_select_own on public.shipment_sync
  for select to authenticated using (auth.uid() = owner_id);
create policy shipment_sync_insert_own on public.shipment_sync
  for insert to authenticated with check (auth.uid() = owner_id);
create policy shipment_sync_update_own on public.shipment_sync
  for update to authenticated
  using (auth.uid() = owner_id) with check (auth.uid() = owner_id);
create policy shipment_sync_delete_own on public.shipment_sync
  for delete to authenticated using (auth.uid() = owner_id);

create index if not exists shipment_sync_owner_updated_idx
  on public.shipment_sync (owner_id, updated_at desc);

create or replace function public.shipment_sync_set_updated_at()
returns trigger language plpgsql security invoker set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists shipment_sync_set_updated_at on public.shipment_sync;
create trigger shipment_sync_set_updated_at
before update on public.shipment_sync
for each row execute function public.shipment_sync_set_updated_at();

-- تنظيف اختياري يدوي، على دفعات، وبعد أخذ نسخة احتياطية ومراجعة التقرير.
-- لا تستدعِ هذه الدالة من التطبيق تلقائياً.
create or replace function public.purge_old_shipment_tombstones(
  p_owner_id uuid,
  p_before timestamptz default now() - interval '30 days',
  p_batch_size integer default 500
)
returns integer language plpgsql security invoker set search_path = public
as $$
declare deleted_count integer;
begin
  if p_batch_size < 1 or p_batch_size > 5000 then
    raise exception 'p_batch_size must be between 1 and 5000';
  end if;
  with doomed as (
    select owner_id, record_id
    from public.shipment_sync
    where owner_id = p_owner_id
      and deleted_at is not null
      and deleted_at < p_before
    order by deleted_at asc
    limit p_batch_size
    for update
  )
  delete from public.shipment_sync s
  using doomed d
  where s.owner_id = d.owner_id and s.record_id = d.record_id;
  get diagnostics deleted_count = row_count;
  return deleted_count;
end;
$$;

revoke all on function public.purge_old_shipment_tombstones(uuid, timestamptz, integer) from public;
revoke all on function public.purge_old_shipment_tombstones(uuid, timestamptz, integer) from authenticated;
-- امنحها فقط لمشغل موثوق بعد موافقة منفصلة، إن لزم:
-- grant execute on function public.purge_old_shipment_tombstones(uuid, timestamptz, integer) to service_role;
