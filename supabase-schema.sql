-- OutreachOS leads table for Supabase.
-- Run this once in Supabase: Dashboard > SQL Editor > New query > paste > Run.

create table if not exists public.leads (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  source_file text not null,                -- uploaded file name
  campaign    text not null default '',     -- sheet name (one campaign per sheet)
  row_num     integer not null default 0,   -- original row order inside the CSV
  data        jsonb not null default '{}'::jsonb, -- every CSV column of the row
  status      text not null default 'Pending'
              check (status in ('Pending', 'Success', 'Could not contact', 'Failed')),
  notes       text not null default '',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- If you already ran an earlier version of this script, this adds the new column safely.
alter table public.leads add column if not exists campaign text not null default '';

create index if not exists leads_user_campaign_idx on public.leads (user_id, campaign);
create index if not exists leads_user_file_idx on public.leads (user_id, source_file);
create index if not exists leads_user_status_idx on public.leads (user_id, status);

-- Keep updated_at fresh on every change.
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists leads_set_updated_at on public.leads;
create trigger leads_set_updated_at
  before update on public.leads
  for each row execute function public.set_updated_at();

-- Row Level Security: each signed-in user can only see and change their own rows.
alter table public.leads enable row level security;

drop policy if exists "leads select own" on public.leads;
drop policy if exists "leads insert own" on public.leads;
drop policy if exists "leads update own" on public.leads;
drop policy if exists "leads delete own" on public.leads;

create policy "leads select own" on public.leads
  for select to authenticated using (user_id = (select auth.uid()));

create policy "leads insert own" on public.leads
  for insert to authenticated with check (user_id = (select auth.uid()));

create policy "leads update own" on public.leads
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "leads delete own" on public.leads
  for delete to authenticated using (user_id = (select auth.uid()));
