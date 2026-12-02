-- Leasing og lån på biler og maskiner, med nedtelling til hver avtale er ferdig nedbetalt.
-- Bare leder ser og endrer avtalene.
create table if not exists public.finansiering (
  id           uuid primary key default gen_random_uuid(),
  bedrift_id   smallint not null default public.min_bedrift() references public.bedrifter(id),
  kreditor     text not null default '',
  avtalenr     text not null default '',
  type         text not null default 'leasing' check (type in ('leasing', 'lan', 'leie')),
  objekt       text not null check (length(trim(objekt)) > 0),
  regnr        text not null default '',
  startdato    date not null,
  sluttdato    date not null check (sluttdato > startdato),
  terminbelop  numeric(12,2) not null check (terminbelop >= 0),
  mva          boolean not null default true,
  merknad      text not null default '',
  opprettet    timestamptz not null default now()
);
alter table public.finansiering enable row level security;
create policy finansiering_les on public.finansiering for select using (bedrift_id = public.min_bedrift() and public.er_leder());
create policy finansiering_ny on public.finansiering for insert with check (bedrift_id = public.min_bedrift() and public.er_leder());
create policy finansiering_endre on public.finansiering for update using (bedrift_id = public.min_bedrift() and public.er_leder()) with check (bedrift_id = public.min_bedrift() and public.er_leder());
create policy finansiering_slett on public.finansiering for delete using (bedrift_id = public.min_bedrift() and public.er_leder());
