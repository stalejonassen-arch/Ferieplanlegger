-- ByggLogg Kontrakt, pilot: kontrakt per prosjekt (NS 8405–8407 og NS 8415–8417), kontraktsfrister,
-- NS-saker (hendelser som kan gi krav) og varsler inn og ut. Tillegg og timer kan knyttes til en sak,
-- så endringsregisteret og regningsarbeidet bygger på det som allerede føres.
-- Appen holder orden på frister og varsler. Den avgjør ingen juridiske spørsmål.

-- ---------------------------------------------------------------------------
-- Kontrakter
-- ---------------------------------------------------------------------------
create table public.kontrakter (
  id                    uuid primary key default gen_random_uuid(),
  bedrift_id            smallint not null default 1 references public.bedrifter(id),
  prosjekt_id           uuid not null unique references public.prosjekter(id) on delete cascade,
  standard              text not null check (standard in ('8405', '8406', '8407', '8415', '8416', '8417')),
  kontraktssum          numeric(14,2),
  dagmulkt_promille     numeric(5,2) check (dagmulkt_promille is null or dagmulkt_promille between 0 and 100),
  fakturert_hittil      numeric(14,2) check (fakturert_hittil is null or fakturert_hittil >= 0), -- ført for hånd når fakturaene ikke hentes fra Visma (eks. mva)
  sluttfrist            date,
  overtakelse           date,
  sluttoppstilling_sendt date,                        -- når sluttoppstillingen ble sendt byggherren
  sikkerhet             text not null default '',
  bh_navn               text not null default '',   -- byggherrens representant
  bh_epost              text not null default '',
  bh_telefon            text not null default '',
  epost_skriftlig       boolean not null default false,  -- er det avtalt at e-post gjelder som skriftlig?
  bh_skjema             boolean not null default false,  -- krever byggherren egne skjema for varsler?
  varsel_dager          smallint not null default 5 check (varsel_dager between 1 and 30), -- egen frist for «uten ugrunnet opphold»
  notat                 text not null default '',
  opprettet_av          uuid references public.ansatte(id) on delete set null,
  opprettet             timestamptz not null default now(),
  oppdatert             timestamptz not null default now()
);

create table public.kontrakt_frister (
  id           uuid primary key default gen_random_uuid(),
  bedrift_id   smallint not null default 1 references public.bedrifter(id),
  kontrakt_id  uuid not null references public.kontrakter(id) on delete cascade,
  type         text not null check (type in ('delfrist', 'sluttfrist', 'ettaarsbefaring', 'garanti', 'annet')),
  tittel       text not null check (length(trim(tittel)) > 0),
  dato         date not null,
  dagmulkt     boolean not null default false,
  ferdig       boolean not null default false
);
create index kontrakt_frister_kontrakt on public.kontrakt_frister (kontrakt_id);

-- ---------------------------------------------------------------------------
-- NS-saker: noe har skjedd som kan gi krav på tid eller penger
-- ---------------------------------------------------------------------------
create table public.ns_saker (
  id            uuid primary key default gen_random_uuid(),
  bedrift_id    smallint not null default 1 references public.bedrifter(id),
  kontrakt_id   uuid not null references public.kontrakter(id) on delete cascade,
  prosjekt_id   uuid not null references public.prosjekter(id) on delete cascade,
  nr            integer not null,
  type          text not null check (type in ('endring', 'irregulaer', 'medvirkning', 'forsering', 'plunder_heft', 'rigg_drift', 'indeks', 'mengde', 'annet')),
  tittel        text not null check (length(trim(tittel)) > 0),
  beskrivelse   text not null default '',
  oppdaget      timestamptz not null default now(),
  meldt_av      uuid references public.ansatte(id) on delete set null,
  ansvarlig_id  uuid references public.ansatte(id) on delete set null,
  avvik_id      uuid references public.avvik(id) on delete set null,
  dagbok_id     uuid references public.dagbok(id) on delete set null,
  status        text not null default 'ny' check (status in ('ny', 'varslet', 'krav', 'avklart', 'avvist', 'bestridt', 'lukket')),
  belop         numeric(14,2),
  dager         integer check (dager is null or dager >= 0),  -- krav om fristforlengelse
  regning       boolean not null default false,              -- arbeidet gjøres på regning (ukeoppgaver)
  opprettet     timestamptz not null default now(),
  unique (kontrakt_id, nr)
);
create index ns_saker_prosjekt on public.ns_saker (prosjekt_id);

-- ---------------------------------------------------------------------------
-- Varsler: det vi sender og det vi får
-- ---------------------------------------------------------------------------
create table public.ns_varsler (
  id            uuid primary key default gen_random_uuid(),
  bedrift_id    smallint not null default 1 references public.bedrifter(id),
  sak_id        uuid not null references public.ns_saker(id) on delete cascade,
  retning       text not null check (retning in ('ut', 'inn')),
  type          text not null check (type in ('varsel', 'krav', 'svar', 'innsigelse', 'forbehold')),
  tekst         text not null default '',
  sendt         timestamptz,            -- null = utkast
  sendt_til     text not null default '',
  lest          timestamptz,            -- lesekvittering fra byggherren (steg 2)
  token         uuid not null unique default gen_random_uuid(),  -- lenke til byggherren (steg 2)
  svar          text not null default '',
  svar_tid      timestamptz,
  opprettet_av  uuid references public.ansatte(id) on delete set null,
  opprettet     timestamptz not null default now()
);
create index ns_varsler_sak on public.ns_varsler (sak_id);

-- Tillegg og timer kan høre til en NS-sak
alter table public.tillegg add column if not exists sak_id uuid references public.ns_saker(id) on delete set null;
alter table public.timer   add column if not exists sak_id uuid references public.ns_saker(id) on delete set null;

create index if not exists timer_sak on public.timer (sak_id) where sak_id is not null;
-- Timene må ligge på samme prosjekt som saken. «zz»: kjører etter vaktene som kan flytte timene til et annet prosjekt.
create or replace function public.timer_sak_vakt() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.sak_id is not null and not exists (select 1 from public.ns_saker where id = new.sak_id and prosjekt_id = new.prosjekt_id) then
    raise exception 'Saken hører til et annet prosjekt.' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger timer_zz_sak before insert or update on public.timer
  for each row when (new.sak_id is not null) execute function public.timer_sak_vakt();

-- Endringsregister: på NS-prosjekter godkjennes tillegget (endringsordren) av byggherrens representant,
-- ikke av kunden på skjermen. Godkjenningen dokumenteres med hvor den står (EO-nr., e-post, møtereferat).
alter table public.tillegg add column if not exists bh_ref text not null default '';

create or replace function public.tillegg_vakt() returns trigger
language plpgsql security definer set search_path = public as $$
declare ns boolean;
begin
  ns := exists (select 1 from public.kontrakter where prosjekt_id = new.prosjekt_id);
  if new.sak_id is not null and not exists (select 1 from public.ns_saker where id = new.sak_id and prosjekt_id = new.prosjekt_id) then
    raise exception 'Saken hører til et annet prosjekt.' using errcode = 'P0001';
  end if;
  if tg_op = 'INSERT' then
    new.opprettet_av := public.mitt_ansatt_id();
    new.bedrift_id := public.min_bedrift();
    if not public.er_leder() and new.status not in ('utkast', 'signert') then new.status := 'utkast'; end if;
  else
    new.opprettet_av := old.opprettet_av; new.bedrift_id := old.bedrift_id;
    if not public.er_leder() then
      -- Prosjektleder kan koble et godkjent tillegg til en sak (endringsregisteret), men ikke endre noe annet
      if old.status <> 'utkast' and not (public.er_planlegger() and (to_jsonb(new) - 'sak_id') = (to_jsonb(old) - 'sak_id')) then
        raise exception 'Tilleggsarbeidet er signert og kan bare endres av leder.' using errcode = 'P0001';
      end if;
      if new.status not in ('utkast', 'signert') then new.status := old.status; end if;
    end if;
  end if;
  if new.status = 'signert' and (tg_op = 'INSERT' or old.status <> 'signert') then
    if ns then
      if not public.er_planlegger() then
        raise exception 'På NS-prosjekter registrerer leder eller prosjektleder godkjenningen fra byggherren.' using errcode = 'P0001';
      end if;
      if length(trim(new.signert_navn)) = 0 or length(trim(new.bh_ref)) = 0 then
        raise exception 'Skriv hvem hos byggherren som godkjente, og hvor godkjenningen står.' using errcode = 'P0001';
      end if;
    elsif length(trim(new.signert_navn)) = 0 or length(new.signatur) < 100 then
      raise exception 'Kunden må skrive navnet sitt og signere.' using errcode = 'P0001';
    end if;
    new.signert_tid := now();
  end if;
  return new;
end $$;

-- Bilder fra «Meld hendelse» hører til saken (og prosjektet). Slettes saken, blir bildet liggende på prosjektet.
alter table public.bilder  add column if not exists sak_id uuid references public.ns_saker(id) on delete set null;
create index if not exists bilder_sak on public.bilder (sak_id) where sak_id is not null;

-- ---------------------------------------------------------------------------
-- Vakter: riktig bedrift, prosjekt og løpenummer settes av databasen
-- ---------------------------------------------------------------------------
create or replace function public.kontrakt_vakt() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.bedrift_id := (select bedrift_id from public.prosjekter where id = new.prosjekt_id);
  if new.bedrift_id is distinct from public.min_bedrift() then raise exception 'Prosjektet finnes ikke.'; end if;
  if tg_op = 'INSERT' then new.opprettet_av := public.mitt_ansatt_id(); end if;
  new.oppdatert := now();
  return new;
end $$;
create trigger kontrakt_vakt before insert or update on public.kontrakter
  for each row execute function public.kontrakt_vakt();

create or replace function public.kontrakt_frist_vakt() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.bedrift_id := (select bedrift_id from public.kontrakter where id = new.kontrakt_id);
  if new.bedrift_id is distinct from public.min_bedrift() then raise exception 'Kontrakten finnes ikke.'; end if;
  return new;
end $$;
create trigger kontrakt_frist_vakt before insert or update on public.kontrakt_frister
  for each row execute function public.kontrakt_frist_vakt();

create or replace function public.ns_sak_vakt() returns trigger
language plpgsql security definer set search_path = public as $$
declare k record;
begin
  select bedrift_id, prosjekt_id into k from public.kontrakter where id = new.kontrakt_id;
  if k.bedrift_id is distinct from public.min_bedrift() then raise exception 'Kontrakten finnes ikke.'; end if;
  new.bedrift_id := k.bedrift_id;
  new.prosjekt_id := k.prosjekt_id;
  -- Ansvarlig, avvik og dagbok må høre til samme bedrift, ellers kan et varsel havne hos en annen kunde
  if new.ansvarlig_id is not null and not exists (select 1 from public.ansatte where id = new.ansvarlig_id and bedrift_id = k.bedrift_id) then raise exception 'Den ansvarlige finnes ikke.' using errcode = 'P0001'; end if;
  if new.avvik_id is not null and not exists (select 1 from public.avvik where id = new.avvik_id and bedrift_id = k.bedrift_id) then raise exception 'Avviket finnes ikke.' using errcode = 'P0001'; end if;
  if new.dagbok_id is not null and not exists (select 1 from public.dagbok where id = new.dagbok_id and bedrift_id = k.bedrift_id) then raise exception 'Dagboken finnes ikke.' using errcode = 'P0001'; end if;
  if tg_op = 'INSERT' then
    perform pg_advisory_xact_lock(hashtext(new.kontrakt_id::text));
    new.nr := coalesce((select max(nr) from public.ns_saker where kontrakt_id = new.kontrakt_id), 0) + 1;
    new.meldt_av := public.mitt_ansatt_id();
  else
    new.nr := old.nr; new.meldt_av := old.meldt_av; new.oppdaget := old.oppdaget;
  end if;
  return new;
end $$;
create trigger ns_sak_vakt before insert or update on public.ns_saker
  for each row execute function public.ns_sak_vakt();

create or replace function public.ns_varsel_vakt() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.bedrift_id := (select bedrift_id from public.ns_saker where id = new.sak_id);
  if new.bedrift_id is distinct from public.min_bedrift() then raise exception 'Saken finnes ikke.'; end if;
  if tg_op = 'INSERT' then new.opprettet_av := public.mitt_ansatt_id();
  else
    new.token := old.token;
    -- Et sendt varsel kan ikke endres i ettertid (bevis). Bare kvittering og svar kan legges til.
    if old.sendt is not null and (new.tekst is distinct from old.tekst or new.sendt is distinct from old.sendt
       or new.type is distinct from old.type or new.retning is distinct from old.retning or new.sendt_til is distinct from old.sendt_til) then
      raise exception 'Et sendt varsel kan ikke endres.';
    end if;
  end if;
  -- Status på saken følger varslene vi sender
  if new.retning = 'ut' and new.sendt is not null and (tg_op = 'INSERT' or old.sendt is null) then
    update public.ns_saker set status = case
      when new.type = 'krav' and status in ('ny', 'varslet') then 'krav'
      when new.type = 'varsel' and status = 'ny' then 'varslet'
      else status end
    where id = new.sak_id;
  end if;
  return new;
end $$;
create trigger ns_varsel_vakt before insert or update on public.ns_varsler
  for each row execute function public.ns_varsel_vakt();

-- ---------------------------------------------------------------------------
-- Tilgang: alle ansatte ser og kan melde saker; leder og prosjektledere styrer kontrakt og varsler
-- ---------------------------------------------------------------------------
alter table public.kontrakter       enable row level security;
alter table public.kontrakt_frister enable row level security;
alter table public.ns_saker         enable row level security;
alter table public.ns_varsler       enable row level security;

create policy kontrakter_les on public.kontrakter for select to authenticated using (bedrift_id = public.min_bedrift());
create policy kontrakter_ny on public.kontrakter for insert to authenticated with check (public.er_planlegger());
create policy kontrakter_endre on public.kontrakter for update to authenticated
  using (bedrift_id = public.min_bedrift() and public.er_planlegger()) with check (bedrift_id = public.min_bedrift());
create policy kontrakter_slett on public.kontrakter for delete to authenticated
  using (bedrift_id = public.min_bedrift() and public.er_leder());

create policy kontrakt_frister_les on public.kontrakt_frister for select to authenticated using (bedrift_id = public.min_bedrift());
create policy kontrakt_frister_skriv on public.kontrakt_frister for all to authenticated
  using (bedrift_id = public.min_bedrift() and public.er_planlegger()) with check (public.er_planlegger());

create policy ns_saker_les on public.ns_saker for select to authenticated using (bedrift_id = public.min_bedrift());
create policy ns_saker_ny on public.ns_saker for insert to authenticated with check (public.er_ansatt());
create policy ns_saker_endre on public.ns_saker for update to authenticated
  using (bedrift_id = public.min_bedrift() and (public.er_planlegger() or (meldt_av = public.mitt_ansatt_id() and status = 'ny')))
  with check (bedrift_id = public.min_bedrift());
create policy ns_saker_slett on public.ns_saker for delete to authenticated
  using (bedrift_id = public.min_bedrift() and public.er_leder());

create policy ns_varsler_les on public.ns_varsler for select to authenticated using (bedrift_id = public.min_bedrift());
create policy ns_varsler_ny on public.ns_varsler for insert to authenticated with check (public.er_planlegger());
create policy ns_varsler_endre on public.ns_varsler for update to authenticated
  using (bedrift_id = public.min_bedrift() and public.er_planlegger()) with check (bedrift_id = public.min_bedrift());
create policy ns_varsler_slett on public.ns_varsler for delete to authenticated
  using (bedrift_id = public.min_bedrift() and public.er_planlegger() and sendt is null);

-- ---------------------------------------------------------------------------
-- «Kan gi krav?»: forslag appen finner i dagbok, avvik og timer. Prosjektleder kan si «ikke relevant»,
-- og da vises forslaget ikke igjen. Forslag som blir til en sak, kobles via ns_saker (dagbok_id/avvik_id).
-- ---------------------------------------------------------------------------
create table public.ns_forslag_avvist (
  bedrift_id   smallint not null default 1 references public.bedrifter(id),
  kontrakt_id  uuid not null references public.kontrakter(id) on delete cascade,
  kilde        text not null check (kilde in ('dagbok', 'avvik', 'timer')),
  kilde_id     text not null,
  avvist_av    uuid references public.ansatte(id) on delete set null default public.mitt_ansatt_id(),
  tid          timestamptz not null default now(),
  primary key (kontrakt_id, kilde, kilde_id)
);
create or replace function public.ns_forslag_vakt() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.bedrift_id := (select bedrift_id from public.kontrakter where id = new.kontrakt_id);
  if new.bedrift_id is distinct from public.min_bedrift() then raise exception 'Kontrakten finnes ikke.'; end if;
  new.avvist_av := public.mitt_ansatt_id();
  return new;
end $$;
create trigger ns_forslag_vakt before insert on public.ns_forslag_avvist
  for each row execute function public.ns_forslag_vakt();
alter table public.ns_forslag_avvist enable row level security;
create policy ns_forslag_les on public.ns_forslag_avvist for select to authenticated using (bedrift_id = public.min_bedrift());
create policy ns_forslag_ny on public.ns_forslag_avvist for insert to authenticated with check (public.er_planlegger());
create policy ns_forslag_slett on public.ns_forslag_avvist for delete to authenticated
  using (bedrift_id = public.min_bedrift() and public.er_planlegger());
revoke all on public.ns_forslag_avvist from anon;
grant select, insert, delete on public.ns_forslag_avvist to authenticated;

-- ---------------------------------------------------------------------------
-- Ferdiggrad: prosjektleder anslår hvor langt jobben er kommet. Sluttprognosen (timer, ferdigdato, dagmulkt) regnes i appen.
-- Bare leder og prosjektleder ser anslagene. Ett anslag per dag per kontrakt.
-- ---------------------------------------------------------------------------
create table public.kontrakt_fremdrift (
  id             uuid primary key default gen_random_uuid(),
  bedrift_id     smallint not null default 1 references public.bedrifter(id),
  kontrakt_id    uuid not null references public.kontrakter(id) on delete cascade,
  dato           date not null default current_date,
  prosent        numeric(4,1) not null check (prosent between 0 and 100),
  merknad        text not null default '',
  registrert_av  uuid references public.ansatte(id) on delete set null,
  opprettet      timestamptz not null default now(),
  unique (kontrakt_id, dato)
);
create or replace function public.kontrakt_fremdrift_vakt() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.bedrift_id := (select bedrift_id from public.kontrakter where id = new.kontrakt_id);
  if new.bedrift_id is distinct from public.min_bedrift() then raise exception 'Kontrakten finnes ikke.'; end if;
  new.registrert_av := public.mitt_ansatt_id();
  return new;
end $$;
create trigger kontrakt_fremdrift_vakt before insert or update on public.kontrakt_fremdrift
  for each row execute function public.kontrakt_fremdrift_vakt();
alter table public.kontrakt_fremdrift enable row level security;
create policy kontrakt_fremdrift_alt on public.kontrakt_fremdrift for all to authenticated
  using (bedrift_id = public.min_bedrift() and public.er_planlegger()) with check (bedrift_id = public.min_bedrift() and public.er_planlegger());
revoke all on public.kontrakt_fremdrift from anon;
grant select, insert, update, delete on public.kontrakt_fremdrift to authenticated;

-- ---------------------------------------------------------------------------
-- Byggemøter: møtet, når referatet kom, og frist for innsigelser (kontraktens «uten ugrunnet opphold», varsel_dager).
-- Punkter i referatet kan bli NS-saker, eller merkes med innsigelse. Bare leder og prosjektleder fører møtene.
-- ---------------------------------------------------------------------------
create table public.byggemoter (
  id                uuid primary key default gen_random_uuid(),
  bedrift_id        smallint not null default 1 references public.bedrifter(id),
  kontrakt_id       uuid not null references public.kontrakter(id) on delete cascade,
  nr                integer not null,
  dato              date not null,
  tittel            text not null default '',
  referat_mottatt   date,                       -- null = referatet er ikke kommet
  gjennomgatt       date,                       -- lest, og ingenting å innvende
  innsigelse_sendt  date,                       -- innsigelse mot referatet er sendt
  notat             text not null default '',
  opprettet_av      uuid references public.ansatte(id) on delete set null,
  opprettet         timestamptz not null default now(),
  unique (kontrakt_id, nr),
  check (referat_mottatt is null or referat_mottatt >= dato)
);
create table public.byggemote_punkter (
  id          uuid primary key default gen_random_uuid(),
  bedrift_id  smallint not null default 1 references public.bedrifter(id),
  mote_id     uuid not null references public.byggemoter(id) on delete cascade,
  nr          text not null default '',        -- punktnummeret i referatet, f.eks. «4.2»
  tekst       text not null check (length(trim(tekst)) > 0),
  innsigelse  boolean not null default false,  -- vi er uenige i det som står
  merknad     text not null default '',        -- hva som er feil, eller hva vi mener
  sak_id      uuid references public.ns_saker(id) on delete set null,
  opprettet   timestamptz not null default now()
);
create index byggemote_punkter_mote on public.byggemote_punkter (mote_id);

create or replace function public.byggemote_vakt() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.bedrift_id := (select bedrift_id from public.kontrakter where id = new.kontrakt_id);
  if new.bedrift_id is distinct from public.min_bedrift() then raise exception 'Kontrakten finnes ikke.'; end if;
  if tg_op = 'INSERT' then
    perform pg_advisory_xact_lock(hashtext('mote' || new.kontrakt_id::text));
    new.nr := coalesce((select max(nr) from public.byggemoter where kontrakt_id = new.kontrakt_id), 0) + 1;
    new.opprettet_av := public.mitt_ansatt_id();
  else
    new.nr := old.nr; new.kontrakt_id := old.kontrakt_id; new.opprettet_av := old.opprettet_av;
  end if;
  return new;
end $$;
create trigger byggemote_vakt before insert or update on public.byggemoter
  for each row execute function public.byggemote_vakt();

create or replace function public.byggemote_punkt_vakt() returns trigger
language plpgsql security definer set search_path = public as $$
declare m record;
begin
  select bedrift_id, kontrakt_id into m from public.byggemoter where id = new.mote_id;
  if m.bedrift_id is distinct from public.min_bedrift() then raise exception 'Møtet finnes ikke.'; end if;
  new.bedrift_id := m.bedrift_id;
  -- Saken må høre til samme kontrakt, ellers havner punktet hos et annet prosjekt (eller en annen bedrift)
  if new.sak_id is not null and not exists (select 1 from public.ns_saker where id = new.sak_id and kontrakt_id = m.kontrakt_id) then
    raise exception 'Saken hører til en annen kontrakt.' using errcode = 'P0001';
  end if;
  if tg_op = 'UPDATE' then new.mote_id := old.mote_id; end if;
  return new;
end $$;
create trigger byggemote_punkt_vakt before insert or update on public.byggemote_punkter
  for each row execute function public.byggemote_punkt_vakt();

alter table public.byggemoter enable row level security;
alter table public.byggemote_punkter enable row level security;
create policy byggemoter_les on public.byggemoter for select to authenticated using (bedrift_id = public.min_bedrift());
create policy byggemoter_skriv on public.byggemoter for all to authenticated
  using (bedrift_id = public.min_bedrift() and public.er_planlegger()) with check (bedrift_id = public.min_bedrift() and public.er_planlegger());
create policy byggemote_punkter_les on public.byggemote_punkter for select to authenticated using (bedrift_id = public.min_bedrift());
create policy byggemote_punkter_skriv on public.byggemote_punkter for all to authenticated
  using (bedrift_id = public.min_bedrift() and public.er_planlegger()) with check (bedrift_id = public.min_bedrift() and public.er_planlegger());
revoke all on public.byggemoter, public.byggemote_punkter from anon;
grant select, insert, update, delete on public.byggemoter, public.byggemote_punkter to authenticated;

-- ---------------------------------------------------------------------------
-- Regningsarbeid: én oppgave per uke til byggherren (timer, materiell, pris). Linjene fryses når oppgaven er sendt, og da kan
-- bare svaret endres (bevis). Timer som føres senere, kommer på en ny oppgave for samme uke. Bare leder og prosjektleder ser prisene.
-- ---------------------------------------------------------------------------
create table public.regningsoppgaver (
  id            uuid primary key default gen_random_uuid(),
  bedrift_id    smallint not null default 1 references public.bedrifter(id),
  sak_id        uuid not null references public.ns_saker(id) on delete cascade,
  uke           date not null check (extract(isodow from uke) = 1),   -- mandagen i uka
  linjer        jsonb not null default '[]' check (jsonb_typeof(linjer) = 'array'),
  materiell     jsonb not null default '[]' check (jsonb_typeof(materiell) = 'array'),
  timepris      numeric(10,2) check (timepris is null or timepris >= 0),
  paaslag       numeric(5,2) not null default 0 check (paaslag >= 0),
  merknad       text not null default '',
  sendt         date,                         -- null = utkast
  sendt_til     text not null default '',
  svar          text check (svar in ('godkjent', 'innsigelse')),
  svar_dato     date,
  svar_tekst    text not null default '',
  avklart       date,                         -- innsigelsen er besvart eller avklart
  opprettet_av  uuid references public.ansatte(id) on delete set null,
  opprettet     timestamptz not null default now(),
  check (sendt is null or jsonb_array_length(linjer) + jsonb_array_length(materiell) > 0),
  check (svar is null or (sendt is not null and svar_dato is not null and svar_dato >= sendt))
);
create unique index regningsoppgaver_ett_utkast on public.regningsoppgaver (sak_id, uke) where sendt is null;
create index regningsoppgaver_sak on public.regningsoppgaver (sak_id);

create or replace function public.regningsoppgave_vakt() returns trigger
language plpgsql security definer set search_path = public as $$
declare b smallint;
begin
  select bedrift_id into b from public.ns_saker where id = new.sak_id;
  if b is distinct from public.min_bedrift() then raise exception 'Saken finnes ikke.'; end if;
  new.bedrift_id := b;
  if tg_op = 'INSERT' then
    new.opprettet_av := public.mitt_ansatt_id();
  else
    new.sak_id := old.sak_id; new.opprettet_av := old.opprettet_av; new.opprettet := old.opprettet;
    if old.sendt is not null and (new.uke, new.linjer, new.materiell, new.timepris, new.paaslag, new.merknad, new.sendt, new.sendt_til)
       is distinct from (old.uke, old.linjer, old.materiell, old.timepris, old.paaslag, old.merknad, old.sendt, old.sendt_til) then
      raise exception 'En sendt ukeoppgave kan ikke endres.' using errcode = 'P0001';
    end if;
  end if;
  return new;
end $$;
create trigger regningsoppgave_vakt before insert or update on public.regningsoppgaver
  for each row execute function public.regningsoppgave_vakt();

alter table public.regningsoppgaver enable row level security;
create policy regningsoppgaver_les on public.regningsoppgaver for select to authenticated using (bedrift_id = public.min_bedrift() and public.er_planlegger());
create policy regningsoppgaver_ny on public.regningsoppgaver for insert to authenticated with check (bedrift_id = public.min_bedrift() and public.er_planlegger());
create policy regningsoppgaver_endre on public.regningsoppgaver for update to authenticated
  using (bedrift_id = public.min_bedrift() and public.er_planlegger()) with check (bedrift_id = public.min_bedrift() and public.er_planlegger());
create policy regningsoppgaver_slett on public.regningsoppgaver for delete to authenticated
  using (bedrift_id = public.min_bedrift() and public.er_planlegger() and sendt is null);
revoke all on public.regningsoppgaver from anon;
grant select, insert, update, delete on public.regningsoppgaver to authenticated;

-- ---------------------------------------------------------------------------
-- Krav fra våre underentreprenører: når de kom, hva vi svarte, og saken mot byggherren når kravet skal videre.
-- Bare leder og prosjektleder ser dem (beløp og uenighet med andre firmaer).
-- ---------------------------------------------------------------------------
create table public.ue_krav (
  id             uuid primary key default gen_random_uuid(),
  bedrift_id     smallint not null default 1 references public.bedrifter(id),
  kontrakt_id    uuid not null references public.kontrakter(id) on delete cascade,
  nr             integer not null,
  firma          text not null check (length(trim(firma)) > 0),
  standard       text not null default '8415' check (standard in ('8415', '8416', '8417', 'annet')),
  tittel         text not null check (length(trim(tittel)) > 0),
  beskrivelse    text not null default '',
  mottatt        date not null,
  belop          numeric(14,2),
  dager          integer check (dager is null or dager >= 0),
  svar           text check (svar in ('godtatt', 'delvis', 'avvist')),
  svar_dato      date,
  svar_tekst     text not null default '',
  belop_godtatt  numeric(14,2),
  dager_godtatt  integer check (dager_godtatt is null or dager_godtatt >= 0),
  videre         boolean,                     -- skal kravet videre til byggherren? null = ikke vurdert
  sak_id         uuid references public.ns_saker(id) on delete set null,
  opprettet_av   uuid references public.ansatte(id) on delete set null,
  opprettet      timestamptz not null default now(),
  unique (kontrakt_id, nr),
  check ((svar is null) = (svar_dato is null)),
  check (svar_dato is null or svar_dato >= mottatt)
);

create or replace function public.ue_krav_vakt() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' then
    new.kontrakt_id := old.kontrakt_id; new.nr := old.nr; new.opprettet_av := old.opprettet_av; new.opprettet := old.opprettet;
    -- Slettes saken mot byggherren, må kravet vurderes på nytt (kjøres også av «on delete set null»)
    if old.sak_id is not null and new.sak_id is null then new.videre := null; end if;
    new.bedrift_id := old.bedrift_id;  -- ikke slå opp kontrakten: den kan være under sletting
  else
    new.bedrift_id := (select bedrift_id from public.kontrakter where id = new.kontrakt_id);
  end if;
  if new.bedrift_id is distinct from public.min_bedrift() then raise exception 'Kontrakten finnes ikke.'; end if;
  if new.sak_id is not null and not exists (select 1 from public.ns_saker where id = new.sak_id and kontrakt_id = new.kontrakt_id) then
    raise exception 'Saken hører til en annen kontrakt.' using errcode = 'P0001';
  end if;
  if tg_op = 'INSERT' then
    perform pg_advisory_xact_lock(hashtext('uekrav' || new.kontrakt_id::text));
    new.nr := coalesce((select max(nr) from public.ue_krav where kontrakt_id = new.kontrakt_id), 0) + 1;
    new.opprettet_av := public.mitt_ansatt_id();
  end if;
  return new;
end $$;
create trigger ue_krav_vakt before insert or update on public.ue_krav
  for each row execute function public.ue_krav_vakt();

alter table public.ue_krav enable row level security;
create policy ue_krav_alt on public.ue_krav for all to authenticated
  using (bedrift_id = public.min_bedrift() and public.er_planlegger()) with check (bedrift_id = public.min_bedrift() and public.er_planlegger());
revoke all on public.ue_krav from anon;
grant select, insert, update, delete on public.ue_krav to authenticated;

revoke all on public.kontrakter, public.kontrakt_frister, public.ns_saker, public.ns_varsler from anon;
grant select, insert, update, delete on public.kontrakter, public.kontrakt_frister, public.ns_saker, public.ns_varsler to authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.kontrakter, public.kontrakt_frister, public.ns_saker, public.ns_varsler, public.ns_forslag_avvist, public.kontrakt_fremdrift, public.byggemoter, public.byggemote_punkter, public.regningsoppgaver, public.ue_krav;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Fristvarsler: hver morgen kl. 07 (norsk tid) regner paaminnelse (?jobb=frister) ut fristene med samme
-- fristmotor som appen, og sender push til prosjektleder (snart, i dag, passert) og purring til daglig leder
-- (passert). Hvert varsel logges i push_logg, så det går aldri ut to ganger. Mandager sendes også ukestatus til
-- daglig leder (?jobb=ukestatus).
-- ---------------------------------------------------------------------------
create or replace function public.frist_varsle() returns void
language plpgsql security definer set search_path = public as $$
declare
  naa timestamp := now() at time zone 'Europe/Oslo';
  u text := (select verdi from public.plattform_oppsett where nokkel = 'functions_url');
begin
  if u is null or not exists (select 1 from pg_namespace where nspname = 'net') then return; end if;
  if extract(hour from naa) <> 7 then return; end if;
  perform net.http_post(
    url := u || '/paaminnelse?jobb=frister',
    body := '{}'::jsonb,
    headers := '{"Content-Type": "application/json"}'::jsonb
  );
  -- Mandag: ukestatus til daglig leder (e-post og push) med alle aktive NS-prosjekter
  if extract(isodow from naa) = 1 then
    perform net.http_post(
      url := u || '/paaminnelse?jobb=ukestatus',
      body := '{}'::jsonb,
      headers := '{"Content-Type": "application/json"}'::jsonb
    );
  end if;
end $$;
revoke all on function public.frist_varsle() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'cron') then
    if exists (select 1 from cron.job where jobname = 'frist-varsel') then perform cron.unschedule('frist-varsel'); end if;
    -- 5 UTC = 07 sommertid, 6 UTC = 07 vintertid; funksjonen sjekker selv klokka i Norge
    perform cron.schedule('frist-varsel', '0 5,6 * * *', 'select public.frist_varsle()');
  end if;
end $$;
