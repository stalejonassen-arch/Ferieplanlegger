# ByggLogg Kontrakt – plan for piloten

Mål: en NS-kontraktsmodul i ByggLogg som holder orden på frister, varsler og endringer, klar til test på ett prosjekt hos Strand Fasade.
Appen avgjør ingen juridiske spørsmål. Teksten i NS-standardene gjengis ikke, bare punktnumre.

## Regler for hver kjøring

- Jobb bare på grenen `kontrakt-plattform` (salgsversjonen; Ståle valgte 2. jan. 2027 å fortsette der vi har kommet lengst). Aldri flett inn i `plattform` eller `main`, aldri deploy. `kontrakt-pilot` (N L-versjonen) får ingen nye steg.
- Ingen migreringer mot den ekte Supabase-databasen, ingen e-post eller push til ekte mottakere.
- Før hver commit: `npx tsc -b` og `npx vitest run` skal være grønne (unntatt den kjente `svenn.test.ts`-feilen som mangler testfil).
- Ta ett steg (eller en naturlig del av et steg) per kjøring. Kryss av, og skriv kort i loggen nederst.
- Følg stilen i appen: norsk bokmål i kode og tekster, samme mønster som `tillegg`, `avvik` og `befaring`, og legg nye tekster inn i `en.ts`, `pl.ts` og `lt.ts`.
- Trengs et valg som er Ståles (utseende, ordlyd mot byggherren, regler, avsenderadresse), skriv spørsmålet under «Spørsmål til Ståle» og hopp til et annet steg.

## Steg

- [x] 1. Database: `0087_kontrakt.sql` (kontrakter, kontraktsfrister, NS-saker, varsler, kobling fra tillegg og timer) med tilgangstester.
- [x] 2. Regler og fristmotor: `src/lib/ns.ts` med tester (`test/ns.test.ts`).
- [x] 3. API og demo: typer og kall i `src/lib/api.ts`, og et demoprosjekt med NS 8405-kontrakt, saker og varsler i `src/lib/demo.ts`.
- [x] 4. Modul «Kontrakt» i `moduler.ts`, av som standard (slås på per bedrift under Oppsett).
- [x] 5. Kontrakt-fanen på prosjektet (PC): kontraktskort (registrer og rediger), fristliste fra fristmotoren, liste over saker.
- [x] 6. «Meld hendelse» på mobil: fra prosjektet, og som knapp fra avvik og dagbok. Type, kort tekst, bilde. Tre trykk.
- [x] 7. Sak og varsel: sakside med historikk, varselutkast fylt ut fra saken (med punkthenvisning), PDF, «marker som sendt». Selve e-postsendingen venter på Ståle.
- [x] 8. Endringsregister: tillegg koblet til sak, med NS-status og sum. På NS-prosjekter godkjennes endringsordren av byggherrens representant, ikke kunden på skjermen.
- [x] 9. Fristvarsler: fristmotoren inn i `supabase/functions/paaminnelse` (push til prosjektleder, purring til daglig leder når fristen er passert). Skrives og testes, ikke deployes.
- [x] 10. Fristoversikt for daglig leder på tvers av prosjekter.
- [x] 11. Gjennomgang i demo-modus, skjermbilder fra mobil og PC, og en oppsummering til Ståle med det som må godkjennes før drift.

## Runde 2 (etter svar fra Tore Strand 19. des. 2026)

Tore vil ha et system som følger med av seg selv: daglig controllerfunksjon og kontraktsoppfølging, som finner risiko før det blir tap.

- [x] 12. Piloten oppdatert mot main (befaring rom for rom, ny rapportdrakt, timer i pipen, finansiering). Migreringen heter nå `0087_kontrakt.sql` fordi main har tatt 0086.
- [x] 13. «Økonomi og signaler» på Kontrakt-fanen (`src/lib/kontraktOkonomi.ts`, `src/views/KontraktOkonomi.tsx`): kontraktsverdi med godkjente tillegg, fakturert (Visma-ordrer, ellers fakturerte tillegg), gjenstår, penger i spill, materiell, timer mot kalkyle. Signaler: over kalkyle, arbeid foran fakturering, godkjente tillegg ikke fakturert, tillegg som har ventet over 14 dager, varslede saker uten beløp, passert sluttfrist med dagmulkt.
- [x] 14. Risikovarsel uten at noe er meldt: les dagbok, avvik og timer og foreslå «Kan gi krav?» (venting, endringer, manglende underlag, arbeid utenfor beskrivelsen).
- [x] 15. Ukestatus per NS-prosjekt til daglig leder (frister, åpne saker, penger i spill, signaler), som push og e-post.
- [x] 16. Sluttoppgjør: samlet oversikt over krav, varsler og svar, klar til sluttfaktura.

## Runde 3 (gjennomgang 1. jan. 2027 mot Tores svar)

- [x] 17. Sluttprognose: prosjektleder anslår ferdiggraden, appen regner timer ved ferdig jobb, ferdigdato og mulig dagmulkt, og sier fra før fristen eller kalkylen ryker.
- [x] 18. Fristmotoren tettet: spesifisert krav etter varsel og endringsordre, ta stilling til svar/avslag, søksmålsfrist 8 måneder etter overtakelse (også avviste krav). Dagmulkt per hverdag, med mva og tak på 10 %. Sluttfristen flyttes med godkjente dager.
- [x] 19. Timer på sak, signal om arbeid på sak som ikke er varslet, signal når tilleggene nærmer seg 15 %, og saksdokumentasjon som PDF.
- [x] 20. Flyttet til salgsversjonen på grenen `kontrakt-plattform` (fra `plattform`, ikke flettet inn). Firmanavn og logo i brev og PDF kommer fra bedriftens profil, fristjobben bruker `functions_url` fra `plattform_oppsett`, og stengte bedrifter får ingen varsler.
- [ ] 21. Lese kontrakten med KI: fyll ut kontraktskortet, og vis avvikene fra standarden med sidehenvisning. Mennesket godkjenner.
- [ ] 22. Byggemøter og referater: møtet, frist for innsigelser, og punkter som blir saker.
- [ ] 23. Lenke til byggherren for å lese, kvittere og svare på varsler (kolonnen `token` finnes, men er ikke i bruk), og e-postsending fra appen.
- [ ] 24. Regningsarbeid: ukentlige oppgaver til byggherren med kvittering, bygget på timer på sak.
- [ ] 25. Porteføljevisning i kroner på tvers av prosjekter og selskaper.
- [ ] 26. Varsler fra våre underentreprenører, og frister for å svare dem.
- [x] 27. «Byggherren» → «hovedentreprenøren» i resten av skjermtekstene for NS 8415–8417 (gjort i frister, kontraktskort og brev).
- [x] 28. Endringsregisteret til Excel: «Last ned (Excel)» med saker, tillegg, hvem som godkjente og summer, til byggemøter og byggherren.

Ståle 2. jan. 2027: arbeidet skal gå hele tiden. Kjøringen går tre ganger om dagen. Når alle stegene er krysset av, legger kjøringen selv til nye små og konkrete steg her (innenfor reglene over) og fortsetter. Valg som er Ståles går fortsatt under «Spørsmål til Ståle».
- [x] 29. Kontrakt som egen side (uten prosjektkort og modulknapper), med «Gjør dette nå» øverst på vanlig norsk. «Følg opp» heter «Gjør nå», «Økonomi» heter «Penger og prognose».

Til advokaten, i tillegg til malene: 15 %-signalet, om avviste krav skal stå i sluttsummen, og når søksmålsfristen skal regnes fra ved delovertakelse.

## Spørsmål til Ståle

Ståle svarte «ja til alt» 2. des. 2026: varselmalen er godkjent, egne maler for krav og forbehold, PDF med logo og brevhode, «Meld hendelse» over modulknappene, og «Venter på godkjenning» på tillegg. Gjenstår:

- **Avsender på PDF-en:** spørsmålet var «prosjektleder eller daglig leder». Nå står den som skrev varselet (oftest prosjektleder) som avsender, med firmanavnet under. Skal daglig leder stå i stedet, eller begge?
- **Malene for krav og forbehold** er skrevet i samme stil som den godkjente varselmalen. Les dem gjerne (eller la advokaten se) før de brukes mot byggherren.

## Logg

- 2026-11-25: Steg 1 og 2 ferdig. Migrering 0086 og fristmotor med tester. Regeltabellen bruker bare punktnumre som er kontrollert mot CMS Kluge; resten står tomt til advokat har sett over.
- 2026-11-25: Steg 3 ferdig. Typer i `ns.ts`, kall i `api.ts` (egen realtime-kanal, tomme lister hvis tabellene mangler), demoprosjekt «Ny fasade og balkonger, Blomstergata 3» med NS 8405-kontrakt, tre saker, varsler og EO-tillegg. Demoen følger samme regler som databasen; tester i `test/kontrakt.test.ts`.
- 2026-11-26: Steg 4 ferdig. Modulen «Kontrakt (NS)» i `moduler.ts`, av som standard: slås på under Oppsett › Deler av appen, og lagres som «kontraktpaa» i samme kolonne (`moduler_av`), så ingen ny migrering trengs. På i demoen. Tester i `test/moduler.test.ts` og `database.test.ts`.
- 2026-11-27: Steg 5 ferdig. Fanen «Kontrakt» på prosjektet (`src/views/Kontrakt.tsx`): kontraktskort med registrer/endre (leder sletter), fristliste fra fristmotoren med tall på fanen, saksliste, og delfrister i kontrakten (legg til, ferdig, slett). Fanen vises når modulen er på og prosjektet har kontrakt (eller for leder/prosjektleder). Kontraktssum og beløp vises bare for leder/prosjektleder. Skjemahjelpere med tester i `ns.ts`/`test/ns.test.ts`, tekster i en/pl/lt. Sjekket i demo på PC.
- 2026-11-28: Steg 6 ferdig. «Meld hendelse» (`src/views/MeldHendelse.tsx`): på prosjektets Oversikt og Kontrakt-fanen, og som knapp på avvik og dagboksider (teksten fylles inn, og saken kobles til avviket/dagboken). Tre trykk: Meld hendelse → type (store knapper, fem typer fra byggeplassen) → Send, med kort tekst og bilde. Bilder får `sak_id` (lagt til i 0086, ikke kjørt mot databasen) og vises på saken. Hjelpere og tester i `ns.ts`, demo og database. Sjekket i demo på mobil.
- 2026-11-29: Steg 7, første del. Saksiden (`src/views/NsSak.tsx`), åpnes fra saklisten og fristlisten: detaljer med punkthenvisning og fristene for saken, oppfølging (status, ansvarlig, beløp, dager), varsler (nytt utkast, endre/slette utkast, «marker som sendt» med mottaker og dato – låses etterpå, registrer svar), registrering av endringsordre/svar/innsigelse fra byggherren, og historikk. Hjelpere i `ns.ts` med tester i `test/nsSak.test.ts`, tekster i en/pl/lt. Sjekket i demo på PC og mobil. Ordlyden i varselutkastet og PDF venter på Ståle (se spørsmål).
- 2026-11-30: Steg 8 ferdig. Endringsregister på Kontrakt-fanen (`src/views/Endringsregister.tsx`, leder/prosjektleder): én rad per sak med tilleggene som hører til, NS-status og sum (krevd, godkjent, fakturert, ikke godkjent, dager), og tillegg uten sak som kan kobles. Tillegg-fanen på NS-prosjekter: velg sak, og «Godkjent av byggherren» (navn + hvor godkjenningen står) i stedet for «Kunden signerer». Saksiden viser tilleggene på saken. Regelen ligger i ny `tillegg_vakt` og kolonnen `bh_ref` i 0086 (ikke kjørt mot databasen), samme regel i demoen. Tester i `test/endringsregister.test.ts` og `database.test.ts`, tekster i en/pl/lt. Sjekket i demo på PC og mobil.
- 2026-12-01: Steg 9 ferdig. Reglene for fristvarsler i `src/lib/fristvarsel.ts` (bruker fristmotoren i `ns.ts`): «snart» og «i dag» går som push til ansvarlig på saken (ellers den som registrerte kontrakten, ellers leder); passert frist går også som purring til daglig leder, på nytt hver 7. dag. Hvert varsel logges i `push_logg`, så ingenting sendes to ganger. Jobben ligger i `supabase/functions/paaminnelse` (`?jobb=frister`, `&test=1` viser bare hva som ville blitt sendt), og pg_cron kaller den kl. 07 hver dag (lagt til i 0086, ikke kjørt). Sender bare for bedrifter med Kontrakt-modulen på. Funksjonen importerer `src/lib/fristvarsel.ts` direkte (`allowImportingTsExtensions` i tsconfig); sjekket med `deno check`. Ikke deployet. Tester i `test/fristvarsel.test.ts` og `database.test.ts`.
- 2026-12-01: Steg 10 ferdig. «Frister på NS-prosjektene» øverst under Butikk/prosjektleder (`src/views/Fristoversikt.tsx`, leder og prosjektleder, når modulen er på og det finnes kontrakter): passerte, i dag og snart på tvers av aktive prosjekter, med valg for de neste 14 dagene og «Åpne» rett til Kontrakt-fanen. Passerte frister teller med i tallet på fanen. Hjelper `fristoversikt` i `ns.ts` med tester, tekster i en/pl/lt (også fristtekstene fra fristmotoren). Sjekket i demo på PC og mobil.
- 2026-12-01: Steg 11 ferdig. Gjennomgang i demo på mobil (snekker melder hendelse) og PC (daglig leder varsler byggherren og ser fristene flytte seg), uten feil i konsollen. Skjermbilder og oppsummering av hva som må godkjennes før drift i `docs/kontrakt-pilot/` (`OPPSUMMERING.md`). To små funn lagt under spørsmål. Steg 7 står åpent til Ståle har svart om utkastmal og PDF.
- 2026-12-02: Steg 7 ferdig etter svar fra Ståle. «Nytt varsel» fylles ut fra saken (`varselUtkast` i `ns.ts`): godkjent mal for varsel, og forslag til maler for krav (med beløp og dager fra saken) og forbehold; malen byttes når typen byttes før teksten er rettet. «Last ned PDF» på varslene (`src/lib/varselBrev.ts`): brevhode med logo og firmafarger, mottaker, dato, «Vedr.», punkthenvisning, hilsen fra den som skrev varselet, «UTKAST» på det som ikke er sendt. «Meld hendelse» flyttet over modulknappene, og tillegg som venter heter «Venter på godkjenning». Tester i `test/varselBrev.test.ts`, tekster i en/pl/lt, skjermbilder i `docs/kontrakt-pilot/`. Sjekket i demo på PC og mobil.
- 2026-12-19: Steg 12 og 13 ferdig. Flettet main inn (konflikt bare i lastingen i `api.ts`), migreringen omdøpt til 0087. Økonomi og signaler med tester i `test/kontraktOkonomi.test.ts`, tekster i en/pl/lt, demoen har timer og Visma-ordrer på fasadejobben. Skjermbilder `pc-9-okonomi.jpg` og `mobil-9-okonomi.jpg`.
- 2026-12-19: Steg 14 ferdig. «Kan gi krav?» på Kontrakt-fanen (`src/lib/kravForslag.ts`, `src/views/KravForslag.tsx`, leder og prosjektleder): regler som leser dagbok (hindringer og tekst), avvik og timebeskrivelser de siste 30 dagene og foreslår sakstype (arbeid utenfor beskrivelsen, plunder og heft, endring, manglende underlag, venting, uforutsette forhold, økte mengder, forsering), med varslingsfristen regnet fra dagen det skjedde. «Opprett sak» lager saken koblet til dagboken/avviket med riktig oppdaget-dato; «Ikke relevant» lagres i ny tabell `ns_forslag_avvist` (lagt til i 0087, ikke kjørt). Tester i `test/kravForslag.test.ts` og `database.test.ts`, tekster i en/pl/lt, demodata på fasadejobben. Skjermbilde `pc-10-kan-gi-krav.jpg`.
- 2026-12-20: Steg 15 ferdig. Ukestatus (`src/lib/ukestatus.ts`): hver mandag kl. 07 får daglig leder én e-post og ett push med alle aktive NS-prosjekter – passerte frister og frister de neste 7 dagene, åpne saker, penger i spill, fakturert mot kontraktsverdi, signaler og «Kan gi krav?»-forslag, mest presserende prosjekt først. Ny jobb `?jobb=ukestatus` i `paaminnelse` (logges i push_logg per leder per uke; `&test=1` viser e-posten uten å sende), startes av `frist_varsle()` på mandager (0087). I appen: panelet «Ukestatus uke N» under Fristoversikten for leder, med «Se e-posten». `deno check` av funksjonen er grønn. Tester i `test/ukestatus.test.ts`. Skjermbilder `pc-11-ukestatus.jpg` og `epost-ukestatus.jpg`.
- 2026-12-20: Steg 16 ferdig. Sluttoppgjør (`src/lib/sluttoppgjor.ts`, `src/views/Sluttoppgjor.tsx`, `src/lib/sluttoppstillingPdf.ts`): kontraktssum, godkjente tillegg, krav som står åpne (tillegg som venter teller når saken mangler beløp), bestridte og avviste krav, fristforlengelse, fakturert og til gode, varsler og svar per sak, frist 2 måneder etter overtakelse, og advarsler (ikke tallfestet, ikke varslet skriftlig, tillegg ikke godkjent, kontraktssum eller overtakelse mangler). «Last ned sluttoppstilling» lager PDF i rapportdrakten med forside, oppstilling, varsler og forbehold; «UTKAST» til forbehold er sendt. Forbeholdsteksten bør leses av advokat. Tester i `test/sluttoppgjor.test.ts`. Skjermbilde `pc-12-sluttoppgjor.jpg`, eksempel `eksempel-sluttoppstilling.pdf`.
- 2026-12-22: Gjennomgang av design og kode. Flettet main (språkene lastes ved behov). Kontrakt-fanen er delt i «Følg opp», «Økonomi» og «Kontrakten»; snekkeren får «Meld hendelse» øverst. Rettet: fristen for sluttoppstilling forsvant når et forbehold var sendt på en hvilken som helst sak (nå egen dato `kontrakter.sluttoppstilling_sendt` i 0087 og knappen «Marker som sendt»); godkjente tillegg på lukkede og avviste saker falt ut av sluttsummen; ukestatus-push manglet nøkler og ville aldri kommet fram, og en feilet e-post ble logget som sendt; test-kall krever driftsnøkkel (`x-bygglogg-noekkel`), ellers var kontraktstallene åpne; «Kan gi krav?» hopper over «ingen venting» o.l., leser også polsk, og virker på eldre iPhoner; intern merknad og gjentatt tekst gikk ut i varselbrevet.
- 2027-01-01: Steg 17–19 ferdig. `src/lib/prognose.ts`, `src/views/Prognose.tsx`, ny tabell `kontrakt_fremdrift` (bare leder og prosjektleder), `src/lib/sakdok.ts`, `sakdokPdf.ts`, `src/views/SakTimer.tsx`, saksvalg i timeskjemaet og `timer_sak_vakt` i 0087 (ikke kjørt). Rettet: etter et avslag ble det stille på saken, endringsordrer ga ingen frist for kravet, dagmulkten ble regnet per kalenderdag uten mva og uten tak, og «Vårt svar» sto som «Svar fra byggherren» i sluttoppstillingen. Reglene er kontrollert mot CMS Kluge (sluttoppgjør, forsinkelse og dagmulkt). Tester i `test/prognose.test.ts`, `sakdok.test.ts`, `ns.test.ts`, `kontraktOkonomi.test.ts` og `database.test.ts`. Skjermbilder `pc-14-prognose.jpg` og `pc-15-sak-dokumentasjon.jpg`, eksempel `eksempel-saksdokumentasjon.pdf`.
- 2027-01-01 (kveld): Steg 20. Kontrakt er flyttet til `kontrakt-plattform`, sammen med raskere oppstart og mobilendringene fra desember. Nytt i begge versjoner: «Fakturert til nå» kan føres for hånd når salgsordrene ikke kommer fra Visma (uten det ble «til gode» i sluttoppstillingen for høyt), og ansvarlig, avvik og dagbok må høre til samme bedrift. Rettet i salgsversjonen: bare bedrift 1 kunne opprette prosjekter og kunder i appen (0086).
- 2027-01-02: Steg 28. «Last ned (Excel)» på endringsregisteret (`endringsregisterCsv` i `ns.ts`): én linje per sak (type, status, krevd, dager), tilleggene under (pris, status, hvem som godkjente, dato og hvor godkjenningen står), tillegg uten sak og summene til slutt. Test i `test/endringsregister.test.ts`. Laget på `kontrakt-pilot` og tatt inn i `kontrakt-plattform`. Videre arbeid skjer på `kontrakt-plattform`, og den planlagte kjøringen går dit tre ganger om dagen.
- 2027-01-02: Steg 27. `mot(tekst, standard)` i `ns.ts` bytter «byggherren/byggherrens/Byggherre» til hovedentreprenøren på NS 8415–8417, brukt i Meld hendelse, kontraktskortet, sakslisten, saksiden (varsler, historikk, svar), endringsregisteret og Excel-fila, tillegg-fanen, «Kan gi krav?», økonomisignalene (også i ukestatus-e-posten), sluttoppgjøret og sluttoppstillingen som PDF, og saksdokumentasjonen. Oversettelsen trenger ikke nye ord: finnes ikke hovedentreprenør-teksten i ordlista, slås byggherre-utgaven opp og ordet byttes (engelsk «main contractor», polsk «główny wykonawca» med bøyning, litauisk «generalinis rangovas»). Tester i `test/motpart.test.ts`. Igjen: feilmeldingene fra databasen (`tillegg_vakt`) og demoen sier fortsatt «byggherren».

- 2027-01-02: Steg 29 ferdig etter tilbakemelding fra Ståle om at det var vanskelig å se hva som var nytt. `src/lib/gjorNaa.ts` samler frister som haster, «Kan gi krav?» og viktige signaler i én liste: det som kan gi tapt krav først. Fristmotoren er uendret, men hver frist har nå `slag`. Datoer inne i setninger oversettes. Tester i `test/gjorNaa.test.ts`, skjermbilder `pc-16-gjor-naa.jpg` og `mobil-10-gjor-naa.jpg`.

## Før salgsversjonen kan tas i bruk med Kontrakt

1. Kjør migreringene som mangler i databasen til salgsversjonen (sjekket 1. jan. 2027, bare lesing): `0081_hms`, `0082_timer_overstyring`, `0083_rett_stempling`, `0084_stemple_overlapp` og `0085_befaring_rom`. Deretter `0086_egen_bedrift_paa_nye_rader` og `0087_kontrakt`.
2. Last opp funksjonen `paaminnelse` på nytt (fristvarsler og ukestatus).
3. Flett `kontrakt-plattform` inn i `plattform`.
4. Opprett bedriften, fyll ut bedriftsprofilen (navn, org.nr. og logo brukes i brevene), og slå på «Kontrakt (NS)» under Oppsett.
5. Advokat ser over reglene og brevmalene før et ekte varsel sendes.
