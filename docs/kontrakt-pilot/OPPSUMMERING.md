# ByggLogg Kontrakt – gjennomgang i demo og hva som må godkjennes før drift

Gjennomgått 1. desember 2026 i demo-modus (`?demo`, ingen database), på PC (1280 px) og mobil (iPhone 13).
Ingen feil i nettleserkonsollen under gjennomgangen.

## Gjennomgangen

**Snekker på mobil (Ola Nordmann)**

1. Prosjektet «Ny fasade og balkonger, Blomstergata 3» → Oversikt. Kortet «Noe som kan gi krav?» med «Meld hendelse» ligger under modulknappene (`mobil-1-prosjekt.jpg`).
2. «Meld hendelse» → fem store knapper for type (`mobil-2-meld-type.jpg`).
3. «Svikt fra byggherren» → kort tekst (og bilde om ønskelig) → «Send» (`mobil-3-meld-tekst.jpg`, `mobil-4-sendt.jpg`).
4. Saken vises straks på Kontrakt-fanen. Snekkeren ser fristene og sakene, men ikke kontraktssum, beløp eller endringsregister (`mobil-5-kontrakt-snekker.jpg`).

**Daglig leder på PC (Lars Berg)**

1. Butikk/prosjektleder: «Frister på NS-prosjektene» øverst – én passert og én som snart går ut (`pc-1-fristoversikt.jpg`).
2. Kontrakt-fanen: kontraktskort, frister, saker, endringsregister og delfrister (`pc-2-kontrakt.jpg`).
3. Sak 1 (pålegg om ekstra lekting): «Nytt varsel» → utkast → «Marker som sendt» med mottaker og dato (`pc-3-sak-ny.jpg`, `pc-4-marker-sendt.jpg`).
4. Etterpå er varselet låst, saken står som «Varslet», historikken viser hvem som sendte, og fristmotoren har lagt inn «Følg opp svar fra byggherren» en uke fram (`pc-5-sak-varslet.jpg`).
5. Fristoversikten viser ikke lenger varslingsfristen for sak 1 (`pc-6-fristoversikt-etter.jpg`).

**Daglig leder på mobil:** fristoversikten og Kontrakt-fanen (`mobil-6-fristoversikt-leder.jpg`, `mobil-7-kontrakt-leder.jpg`).

## Funnet under gjennomgangen (rettet 2. des. etter svar fra Ståle)

- **«Meld hendelse»** ligger nå over modulknappene på NS-prosjekter, så snekkeren ser den uten å rulle (`mobil-8-meld-overst.jpg`).
- **Tillegg som venter på byggherren** heter nå «Venter på godkjenning» (også summen i endringsregisteret).
- **Varselutkastet** fylles ut fra saken etter den godkjente malen, og kan lastes ned som PDF-brev med firmalogo og brevhode (`pc-8-varsel-utkast.jpg`, `pc-7-varsel-pdf.jpg`).

## Må godkjennes før drift

1. **Migrering `0086_kontrakt.sql`** – ikke kjørt mot databasen. Den lager tabellene `kontrakter`, `kontrakt_frister`, `ns_saker` og `ns_varsler` med tilgangsregler, legger `sak_id` på `tillegg`, `timer` og `bilder`, legger `bh_ref` på `tillegg` med ny `tillegg_vakt` (byggherren godkjenner på NS-prosjekter), og setter opp pg_cron-jobben `frist-varsel` (kl. 07 norsk tid). Bør kjøres på en kopi/gren av databasen først, med tilgangstestene i `test/database.test.ts`.
2. **Deploy av `supabase/functions/paaminnelse`** – ikke deployet. Ny jobb `?jobb=frister` sender push til prosjektleder og purring til daglig leder. Kjør gjerne `?jobb=frister&test=1` mot drift først: den viser hva som ville blitt sendt, uten å sende.
3. **E-postsending av varsler til byggherren** – ikke bygget. Prosjektleder laster ned PDF-en (eller kopierer teksten), sender selv og trykker «Marker som sendt». Før appen kan sende selv trengs avsenderadresse og et eget ja fra Ståle.
4. **Malene for krav og forbehold** – varselmalen er godkjent av Ståle. Malene for krav og forbehold er skrevet i samme stil og bør leses (gjerne av advokat) før de brukes mot byggherren.
5. **Regeltabellen i `src/lib/ns.ts`** – bare punktnumre kontrollert mot CMS Kluge er fylt ut. Resten står tomt til advokat har sett over.
6. **Slå på modulen** «Kontrakt (NS)» for Strand Fasade under Oppsett › Deler av appen (den er av som standard).
