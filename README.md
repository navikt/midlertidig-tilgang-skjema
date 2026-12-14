# Midlertidig tilgang

WebComponent med Aksel-skjema for å be om enkelttilgang til en person.
Komponenten viser skjemaet.
Fagsystemets backend håndterer autorisasjon og kommunikasjon med Tilgangsmaskinen.
Komponenten gjør ingen nettverkskall selv.

## Installer i et fagsystem

Installer pakken med npm eller pnpm, eller [last den som script fra CDN](#last-som-script-fra-cdn).

### Installer CDN-tarballen

Versjon `0.1.1` er publisert på dev-CDN. Den valgfrie suksesshandlingen
beskrevet nedenfor krever `0.1.2` eller nyere.

```sh
npm install --save-exact https://cdn.nav.no/personoversikt/midlertidig-tilgang-skjema/dev/0.1.1/navikt-midlertidig-tilgang-skjema-0.1.1.tgz
```

Med pnpm:

```sh
pnpm add --save-exact https://cdn.nav.no/personoversikt/midlertidig-tilgang-skjema/dev/0.1.1/navikt-midlertidig-tilgang-skjema-0.1.1.tgz
```

For produksjon brukes tilsvarende URL med `/prod/` når versjonen er publisert
og godkjent der.

### Installer fra GitHub Packages

Dere trenger lesetilgang til pakken og
`@navikt:registry=https://npm.pkg.github.com` i `.npmrc`. Erstatt `VERSJON` med
en publisert versjon:

```sh
versjon='VERSJON'
npm install --save-exact "@navikt/midlertidig-tilgang-skjema@${versjon}"
```

Hvis prosjektet henter andre `@navikt`-pakker fra npmjs.org, bruk CDN-tarballen
for å unngå å endre register for hele scopet.

Sjekk inn både pakkereferansen og låsefilen. Typene følger med pakken.
Fagsystemet bundler komponenten selv. Backend trenger ingen avhengighet til pakken.

React, Aksel og CSS følger med. Fagsystemet trenger ikke bruke samme
frontendrammeverk eller samme React- og Aksel-versjon. Komponenten bruker åpen
Shadow DOM og trenger ingen separat CSS-import.

### Last som script fra CDN

`modiapersonoversikt` kan laste skjemaet med samme type script som
internarbeidsflatedekoratøren. Bruk en publisert versjon i stedet for `VERSJON`:

```html
<script
  type="module"
  src="https://cdn.nav.no/personoversikt/midlertidig-tilgang-skjema/prod/VERSJON/midlertidig-tilgang-skjema.wc.js"
></script>
```

Bruk `/dev/` i stedet for `/prod/` i dev-miljøet. CSP må tillate moduler fra `https://cdn.nav.no`.
Modulen registrerer `midlertidig-tilgang-skjema` automatisk. Vent på
`customElements.whenDefined('midlertidig-tilgang-skjema')` før dere setter
properties. Ikke importer npm-pakken som JavaScript når dere bruker denne lastemåten.

Typene ligger i `midlertidig-tilgang-skjema.wc.d.ts` og `types.d.ts` i samme
CDN-mappe. Legg begge i samme lokale mappe og inkluder dem i TypeScript-prosjektet,
eller bruk en `import type` fra npm-pakken med samme versjon.

## Bygg inn skjemaet

Tilby «Be om tilgang» bare når egen backend har bekreftet at avslaget for personen
kan overstyres, og at den ansatte har nødvendige søkerettigheter.
En feil under denne kontrollen skal vises som en feil, ikke tolkes som tillatelse.
Kontrollen erstatter ikke backendens autorisasjon ved innsending.

Eksemplet under bruker npm-pakken. Ved lasting som script fra CDN
erstatter dere `await import(...)` med
`await customElements.whenDefined('midlertidig-tilgang-skjema')`.

Sett verdiene som JavaScript-properties, ikke HTML-attributter:

```ts
import { sendEnkelttilgang, kontrollerTilgangPaNytt, visFeilmelding } from './enkelttilgang-integrasjon';

export async function monterSkjema(container: HTMLElement, brukerId: string) {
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
  container.append(skjema);

  return {
    aapne() {
      skjema.open = true;
    },
    settBrukerId(nyBrukerId: string) {
      skjema.brukerId = nyBrukerId;
    },
    fjern() {
      skjema.removeEventListener('enkelttilgang-opprettet', kontrollerTilgangPaNytt);
      skjema.remove();
    },
  };
}
```

Funksjonene fra `enkelttilgang-integrasjon` må implementeres i fagsystemets egne frontend.
`sendEnkelttilgang` følger typen `Innsending` nedenfor og sender til egen backend.
`visFeilmelding` viser en melding på siden. `kontrollerTilgangPaNytt` invaliderer
eventuell tilgangscache og henter en ny tilgangsbeslutning. Den må håndtere feil
uten å vise beskyttet personinnhold.

Kall `monterSkjema` i nettleseren. Koble knappen til `aapne` først når montering
har lyktes, oppdater med `settBrukerId` ved personbytte, og kall `fjern` ved
avmontering eller navigasjon. I React kan dette gjøres i en effect med en ref til
containeren.

| Property                            | Bruk                                                         |
| ----------------------------------- | ------------------------------------------------------------ |
| `brukerId: string`                  | Personen forespørselen gjelder. Oppdater ved personbytte.    |
| `onSubmit: Innsending`              | Funksjonen som sender til egen backend.                      |
| `open: boolean`                     | Åpner eller lukker dialogen. Standard er `false`.            |
| `suksesshandling?: Suksesshandling` | Valgfri knappetekst og callback etter bekreftet opprettelse. |

Ved SSR må pakken importeres i nettleseren, ikke under
serverrendering. Ikke last flere versjoner av pakken på samme side.

Lytt direkte på `enkelttilgang-opprettet` og eventuelt `enkelttilgang-lukket`.
Hendelsene bobler ikke og inneholder ingen personopplysninger.

**Opprettet-hendelsen er ikke en tilgangsbeslutning.** Innhent en ny beslutning
før beskyttet personinnhold vises. Suksessdialogen blir stående. Fagsystemet
bestemmer når en ny kontroll kjøres, og styrer videre navigasjon og lukking.

Personbytte og lukking tømmer skjemafeltene og avbryter ventende kall.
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

## Innsendingskontrakt

Importer typene fra pakken:

```ts
import type {
  Innsending,
  Innsendingsforesporsel,
  Innsendingsresultat,
  Varighet,
} from '@navikt/midlertidig-tilgang-skjema';
```

`onSubmit` følger den eksporterte typen `Innsending`. Den mottar
`{ brukerId, begrunnelse, varighet }` og `{ signal }`, og returnerer en promise
med et `Innsendingsresultat`. Dette er komponentens kontrakt, ikke
Tilgangsmaskinens API. Egen backend må oversette mellom dem.

### Varighet og feltvalidering

| Valg         | Verdi                                             |
| ------------ | ------------------------------------------------- |
| Ut dagen     | `{ type: 'ut-dagen' }`                            |
| 3 dager      | `{ type: 'tre-dager' }`                           |
| Egendefinert | `{ type: 'egendefinert', tilDato: '2027-01-15' }` |

`tilDato` er en kalenderdato, ikke
et UTC-tidspunkt. Backend bestemmer faktisk utløp etter Tilgangsmaskinens kontrakt.

Skjemaet krever 10–255 tegn etter trimming av begrunnelsen. Egendefinert dato gjør det mulig
å sette en sluttdato inntil tre kalendermåneder frem.

### Resultater

| Resultat                                                 | Bruk når                                                                                                 |
| -------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `{ status: 'opprettet' }`                                | Backend har bekreftet opprettelsen.                                                                      |
| `{ status: 'valideringsfeil', felter: ['begrunnelse'] }` | Backend har avvist ett eller flere skjemafelter.                                                         |
| `{ status: 'teknisk-feil' }`                             | Dere vet at forespørselen ikke ble registrert. Komponenten tillater nytt forsøk.                         |
| `{ status: 'ukjent' }`                                   | Tilgangen kan være opprettet, men utfallet er ikke bekreftet. Ny innsending sperres i den åpne dialogen. |

Ved `valideringsfeil` må `felter` inneholde minst ett gyldig feltnavn:
`begrunnelse`, `varighet` eller `dato`.

## Krav til fagsystemets backend

Implementer eller gjenbruk en rute som **oppretter** enkelttilgang. En rute som
bare sjekker tilgang, er ikke nok. Begge operasjonene trenger nødvendige
konsumentrettigheter.

Ved innsending må backend:

- Utlede den ansatte fra autentisert kontekst, ikke fra en identifikator i payloaden.
- Håndheve fagsystemets autorisasjon og nødvendige søkerettigheter.
- Validere personidentifikator, begrunnelse og varighet på serveren.
- Sikre at avslaget for den konkrete personen kan overstyres, etter Tilgangsmaskinens
  gjeldende kontrakt. Ikke stol på kontrollen som gjorde knappen synlig.
- Kalle Tilgangsmaskinens opprettelses-API med riktig ansattkontekst via Entra ID OBO.

Det er Tilgangsmaskinens regler som avgjør hvilke avslag som kan overstyres.
Komponenten avgjør ikke dette.

Behold fagsystemets autentisering, CSRF-beskyttelse og restriktive CORS-oppsett.
Ikke send tokens til komponenten eller logg personidentifikator og begrunnelse.
Ikke la en cachet positiv tilgangsbeslutning gi tilgang etter at enkelttilgangen
er utløpt.

Returner `opprettet` bare etter bekreftet opprettelse. Tekniske feil før et
opprettelsesforsøk kan gi `teknisk-feil` når handlingen sikkert ikke er utført.
Ved timeout eller brutt forbindelse brukes `ukjent` hvis utfallet ikke kan fastslås.

### Verifiser egen integrasjon

Test hele flyten i eget fagsystem, særlig:

- Overstyrbare avslag med og uten søkerettighet, og avslag som ikke kan overstyres.
- Bekreftet opprettelse etterfulgt av en ny tilgangsbeslutning.
- Feltfeil, tekniske feil før opprettelse og usikkert utfall uten automatisk retry.
- Personbytte, lukking og navigasjon mens innsending pågår.
- At tilgang ikke beholdes gjennom cache etter utløp.

## Prøv lokalt

Bruk Node.js-versjonen i `.nvmrc` og npm-versjonen i `packageManager`:

```sh
npm ci
npm run dev
```

Demoen åpnes på `http://127.0.0.1:5173` og bruker syntetiske data.
Ingen tilgang blir opprettet. Kjør enhetstester med `npm test` og bygg med
`npm run build`. For alle kontroller, inkludert nettlesertester:

```sh
npx playwright install chromium
npm run verify
```

Nettlesertestene bygger en tarball i `artifacts/`, installerer den i en isolert
konsument og kontrollerer typer uten React- og Aksel-avhengigheter hos konsumenten.
De tester også registrering, dialog og hendelser under CSP, ikke fagsystemets
backendintegrasjon. CI lagrer tarballen først når alle kontrollene har bestått.

For å prøve en lokal pakke i et fagsystem:

```sh
# I komponentrepoet:
npm pack --ignore-scripts=false

# I fagsystemets repo, med riktig sti:
npm install /sti/til/navikt-midlertidig-tilgang-skjema-<versjon>.tgz
```

## Lage en release

Øk versjonen med `npm version patch --no-git-tag-version --ignore-scripts`, og få
endringen gjennomgått og merget til `master`. Når riktig versjonscommit finnes på
`master`, oppretter og pusher en vedlikeholder en tilsvarende tag:

```sh
git tag vVERSJON
git push origin refs/tags/vVERSJON
```

**Push av en versjonstag starter offentlig opplasting til dev-CDN og publisering
til GitHub Packages etter beståtte kontroller.** Workflowen avviser avvik mellom
tag og pakkeversjon, og commits som ikke finnes på `master`. Den bygger gjennom
`prepack`, tester tarballen og publiserer den samme filen uten nytt bygg.
CDN-jobbene henter nettleserfilen og typene fra tarballen. De sjekker at alle
publiserte filer har samme innhold som de lokale filene, og overskriver ikke en
eksisterende versjon med annet innhold.

Verifiser integrasjonen mot ekte Tilgangsmaskinen med dev-pakken før prod-jobben
godkjennes under `prod-cdn` i GitHub Actions. Miljøet krever godkjenning fra
`personoversikt`, men tillater egen
godkjenning og admin-bypass etter teamets valgte oppsett.

Oppgrader fagsystemet ved å installere den nye prod-URL-en og oppdatere låsefilen.
For rollback brukes forrige versjonerte URL. Ikke flytt publiserte tags eller
overskriv publiserte pakker.
