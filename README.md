# Midlertidig tilgang

WebComponent med Aksel-skjema for å be om enkelttilgang til en person.
Komponenten viser skjemaet. Fagsystemets eksisterende backend sender forespørselen
til Tilgangsmaskinen.

[Installasjon](#installer-i-et-fagsystem) · [Innbygging](#bygg-inn-skjemaet) ·
[Innsending](#koble-til-innsending) · [Backendkrav](#krav-til-fagsystemets-backend) ·
[Demo](#prøv-lokalt)

## Installer i et fagsystem

Pakken distribueres som en versjonert tarball fra Navs CDN, ikke fra et
npm-register. Versjon `0.1.1` er publisert i dev. Den valgfrie suksesshandlingen
beskrevet nedenfor krever `0.1.2` eller nyere. Etter publisering av en versjon i prod
kan et fagsystem installere den med tilsvarende prod-URL:

```sh
npm install --save-exact https://cdn.nav.no/personoversikt/midlertidig-tilgang-skjema/prod/0.1.2/navikt-midlertidig-tilgang-skjema-0.1.2.tgz
```

URL-en låser versjonen. Sjekk inn både pakkereferansen og fagsystemets låsefil.
Import og TypeScript-typer brukes som før; komponenten lastes ikke fra CDN mens
fagsystemet kjører. Backend trenger ingen avhengighet til pakken.

For lokal utprøving før publisering:

```sh
# I dette repoet:
npm ci
npm pack --ignore-scripts=false

# I fagsystemets repo, med riktig sti til pakken:
npm install /sti/til/navikt-midlertidig-tilgang-skjema-0.1.2.tgz
```

React og Aksel følger med i pakken. Fagsystemet trenger ikke bruke samme
frontendrammeverk eller importere komponentens CSS. `npm pack` bygger automatisk
fra kildekoden gjennom `prepack`. Flagget over sikrer at dette byggeskriptet kjører
også hvis dere har deaktivert npm-skript som standard.

## Bygg inn skjemaet

Tilby «Be om tilgang» når fagsystemets tilgangsbeslutning er overstyrbar og den
ansatte har pilotrettighet. Koble knappen til komponenten:

```ts
import { sendEnkelttilgang, kontrollerTilgangPaNytt, visFeilmelding } from './enkelttilgang-integrasjon';

// Kalles i nettleseren når den ansatte trykker «Be om tilgang»:
async function aapneSkjema(brukerId: string) {
  try {
    await import('@navikt/midlertidig-tilgang-skjema');
  } catch {
    visFeilmelding('Vi kunne ikke åpne skjemaet. Prøv igjen om litt.');
    return;
  }
  const skjema = document.createElement('midlertidig-tilgang-skjema');
  skjema.brukerId = brukerId;
  skjema.onSubmit = sendEnkelttilgang;
  skjema.addEventListener('enkelttilgang-opprettet', kontrollerTilgangPaNytt);
  document.body.append(skjema);
  skjema.open = true;
}
```

Funksjonene fra `enkelttilgang-integrasjon` må implementeres i deres eget repo.
`sendEnkelttilgang` sender til egen backend, og `visFeilmelding` viser en melding
på siden. `kontrollerTilgangPaNytt` henter en ny tilgangsbeslutning før dere viser
personinnhold. Opprettet-hendelsen bekrefter opprettelsen, ikke retten til å vise
personinnhold. Suksessdialogen blir stående. Fagsystemet styrer videre navigasjon
og lukking.

| Property                            | Bruk                                                         |
| ----------------------------------- | ------------------------------------------------------------ |
| `brukerId: string`                  | Personen forespørselen gjelder. Oppdater ved personbytte.    |
| `onSubmit: Innsending`              | Funksjonen som sender forespørselen, se nedenfor.            |
| `open: boolean`                     | Åpne eller lukk dialogen. Standard er `false`.               |
| `suksesshandling?: Suksesshandling` | Valgfri knappetekst og callback etter bekreftet opprettelse. |

Sett verdiene som JavaScript-properties, ikke HTML-attributter. I React kan dere
bruke en ref til elementet. Ved SSR må pakken importeres i nettleseren, ikke under
serverrendering. Ikke last flere versjoner av pakken på samme side.

Lytt direkte på `enkelttilgang-opprettet` og eventuelt `enkelttilgang-lukket`.
Hendelsene bobler ikke og inneholder ingen personopplysninger. Fjern elementet ved
navigasjon. Personbytte og lukking tømmer skjemafeltene og avbryter ventende kall.
Ved frakobling tømmes også `brukerId`.

### Valgfri suksesshandling i Modia

Uten `suksesshandling` beholder suksessdialogen dagens «Lukk»-knapp.
Med konfigurasjon får denne knappen teksten dere angir. Handlingen er bare
tilgjengelig etter at `onSubmit` har returnert `{ status: 'opprettet' }`.

Den eksporterte typen `Suksesshandling` har `tekst: string` og `onClick: () => void`.
Knappeteksten må inneholde annet enn mellomrom, og callbacken må være en funksjon.
Ugyldig konfigurasjon gir `TypeError` når propertyen settes.

Ved aktivering setter komponenten `open = false`, sender den vanlige
`enkelttilgang-lukket`-hendelsen og kaller deretter callbacken én gang for økten.
Callbacken kalles også dersom en lukket-lytter rydder bort konfigurasjonen.
Lukkekryss, Escape, `open = false`, Avbryt, personbytte og avmontering utløser
ikke suksesshandlingen. Det sendes ingen ny opprettet-hendelse ved knappetrykket.

I Modia skal opprettet-lytteren markere tilgangscachen som utdatert, ikke laste
siden på nytt. Bruk denne koblingen i stedet for `kontrollerTilgangPaNytt`-lytteren
i det generelle eksempelet over:

```ts
import type { MidlertidigTilgangSkjema, Suksesshandling } from '@navikt/midlertidig-tilgang-skjema';

export function kobleModiaHandling(skjema: MidlertidigTilgangSkjema, markerTilgangSomUtdatert: () => void) {
  const vedOpprettet = () => markerTilgangSomUtdatert();
  const handling: Suksesshandling = {
    tekst: 'Lukk og last siden på nytt',
    onClick: () => window.location.reload(),
  };
  skjema.suksesshandling = handling;
  skjema.addEventListener('enkelttilgang-opprettet', vedOpprettet);

  return () => {
    skjema.removeEventListener('enkelttilgang-opprettet', vedOpprettet);
    skjema.suksesshandling = undefined;
  };
}
```

Kall funksjonen etter at komponenten er lastet, og kall returfunksjonen ved
avmontering før elementet fjernes. `undefined` gjenoppretter standardknappen.
Konfigurasjonen beholdes ved lukking og personbytte til dere endrer eller fjerner den.

Komponenten utfører ikke omlastingen selv. Fagsystemet må fortsatt hente en ny
ordinær tilgangsbeslutning etter omlasting før beskyttet personinnhold vises.
Ikke bruk `enkelttilgang-opprettet` eller `enkelttilgang-lukket` som reload-signal.

Når `0.1.2` er publisert i dev, kan Modia installere den slik:

```sh
pnpm add --save-exact "@navikt/midlertidig-tilgang-skjema@https://cdn.nav.no/personoversikt/midlertidig-tilgang-skjema/dev/0.1.2/navikt-midlertidig-tilgang-skjema-0.1.2.tgz"
```

Versjon `0.1.1` har ikke denne propertyen. Endringen må publiseres som en ny
versjon; ikke overskriv den eksisterende tarballen.

## Koble til innsending

`onSubmit` følger den eksporterte typen `Innsending`. Den mottar
`{ brukerId, begrunnelse, varighet }` og `{ signal }`, og returnerer en Promise
med ett av resultatene under.

Varighet sendes som `{ type: "ut-dagen" }`, `{ type: "tre-dager" }` eller
`{ type: "egendefinert", tilDato: "2026-12-01" }`. Datoen er på formen
`YYYY-MM-DD`. Backend bestemmer det faktiske utløpet.

| Resultat                                                 | Bruk når                                                                                  |
| -------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `{ status: "opprettet" }`                                | Backend har bekreftet opprettelsen.                                                       |
| `{ status: "valideringsfeil", felter: ["begrunnelse"] }` | Et felt ble avvist. Listen må inneholde minst ett av `begrunnelse`, `varighet` og `dato`. |
| `{ status: "teknisk-feil" }`                             | Dere vet at forespørselen ikke ble registrert. Brukeren kan prøve igjen.                  |
| `{ status: "ukjent" }`                                   | Dere ikke vet om tilgangen ble opprettet. Ny innsending sperres i den åpne dialogen.      |

En avvist Promise eller et ukjent svarformat behandles som `ukjent`. Ikke oversett
en timeout til `teknisk-feil` hvis handlingen kan være utført. Komponenten prøver
ikke automatisk på nytt. Sperren ved `ukjent` gjelder bare den åpne dialogsesjonen,
ikke etter lukking og gjenåpning.

Bruk `signal` i nettverkskallet. Det avbrytes ved lukking, personbytte eller
frakobling. Abort stopper ventingen, men garanterer ikke at serverhandlingen
stoppes. Svar som kommer etter lukking eller personbytte, ignoreres og gir ikke
nødvendigvis en opprettet-hendelse.

Skjemaet krever 10–255 tegn etter trimming av begrunnelsen. Egendefinert dato er
fra i morgen til tre kalendermåneder frem, etter dagen i `Europe/Oslo`.
Grensene beregnes på nytt ved innsending. `tilDato` er en kalenderdato, ikke et
UTC-tidspunkt. «Ut dagen» og «3 dager» sendes som valgkoder. Avklar med backend
om «3 dager» betyr til og med datoen tre kalenderdager frem i Oslo, ikke 72 timer.
Dette er foreløpige skjemaregler, ikke en verifisert kontrakt med Tilgangsmaskinen.

## Krav til fagsystemets backend

Implementer eller gjenbruk en rute som **oppretter** enkelttilgang. En rute som
bare sjekker tilgang, er ikke nok. Komponenten gjør ingen nettverkskall selv.

Backend må bruke den innloggede ansattes kontekst med Entra ID OBO og nødvendige
konsumentrettigheter. Serveren må håndheve pilotrettighet, overstyrbarhet og
validering. Behold fagsystemets CSRF-beskyttelse. Ikke send tokens til komponenten
eller logg personidentifikator og begrunnelse.

Teamet må koble bibliotekets request og resultattyper til Tilgangsmaskinens
gjeldende API. Denne integrasjonen er ikke implementert eller verifisert i repoet.

## Prøv lokalt

Bruk Node.js-versjonen i `.nvmrc` og npm-versjonen i `packageManager`:

```sh
npm ci
npm run dev
```

Demoen åpnes på `http://127.0.0.1:5173` og bruker syntetiske data.
Ingen tilgang blir opprettet. Bygg med `npm run build`, og kjør enhetstester med
`npm test` eller nettlesertester med `npx playwright install chromium` og
`npm run test:e2e`. Nettlesertestene bygger en tarball i `artifacts/`, installerer
den i en isolert konsument og kontrollerer typer uten React/Aksel-avhengigheter.
De tester også registrering, dialog og hendelser under CSP. CI lagrer tarballen
først når alle kontrollene har bestått.

## Lage en release

Øk versjonen med `npm version patch --no-git-tag-version --ignore-scripts`, og få
endringen reviewet og merget til `master`. Når riktig versjonscommit finnes på `master`,
oppretter og pusher en vedlikeholder en tilsvarende tag:

```sh
git tag v0.1.2
git push origin refs/tags/v0.1.2
```

**Push av en versjonstag starter offentlig opplasting til dev-CDN etter beståtte
kontroller.** Workflowen avviser avvik mellom tag og pakkeversjon, og commits som
ikke finnes på `master`. Den bygger gjennom `prepack`, tester tarballen og laster
samme fil til dev og prod uten nytt bygg. SHA-256 kontrolleres før og etter
opplasting. En eksisterende versjon med annet innhold avvises.

For dev byttes `/prod/` med `/dev/` i installasjons-URL-en. Verifiser integrasjonen
mot ekte Tilgangsmaskinen i dev før prod-jobben godkjennes under `prod-cdn` i
GitHub Actions. Miljøet krever godkjenning fra `personoversikt`, men tillater egen
godkjenning og admin-bypass etter teamets valgte oppsett.

Oppgrader fagsystemet ved å installere den nye prod-URL-en og oppdatere låsefilen.
For rollback brukes forrige versjonerte URL. Ikke flytt publiserte tags eller
overskriv publiserte pakker.
