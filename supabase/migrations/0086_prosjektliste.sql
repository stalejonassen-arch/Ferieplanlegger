-- Prosjektlista (Excel) som prosjektlederen fører selv: kunde, type jobb, kalkulerte timer, ordrenr og status.
-- Lastes opp i «Timer i pipen». Radene brukes som kalkyle for prosjekter som mangler det, og jobber som
-- ikke er opprettet i Visma ennå, kommer med i pipen. Én liste per bedrift; ny opplasting erstatter den gamle.
-- Bare leder og prosjektleder ser og endrer den.
create table if not exists public.prosjektliste (
  bedrift_id  smallint primary key default public.min_bedrift() references public.bedrifter(id),
  filnavn     text not null default '',
  rader       jsonb not null default '[]'::jsonb
              check (jsonb_typeof(rader) = 'array' and jsonb_array_length(rader) <= 2000 and length(rader::text) <= 1000000),
  oppdatert   timestamptz not null default now(),
  lastet_av   text not null default ''
);
alter table public.prosjektliste enable row level security;
drop policy if exists prosjektliste_les on public.prosjektliste;
drop policy if exists prosjektliste_ny on public.prosjektliste;
drop policy if exists prosjektliste_endre on public.prosjektliste;
create policy prosjektliste_les on public.prosjektliste for select using (bedrift_id = public.min_bedrift() and public.er_planlegger());
create policy prosjektliste_ny on public.prosjektliste for insert with check (bedrift_id = public.min_bedrift() and public.er_planlegger());
create policy prosjektliste_endre on public.prosjektliste for update using (bedrift_id = public.min_bedrift() and public.er_planlegger())
  with check (bedrift_id = public.min_bedrift() and public.er_planlegger());
