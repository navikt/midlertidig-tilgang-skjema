# Midlertidig tilgang

WebComponent med Aksel-skjema for å be om enkelttilgang til en person.
Komponenten viser skjemaet.
Fagsystemets backend håndterer autorisasjon og kommunikasjon med Tilgangsmaskinen.
Komponenten gjør ingen nettverkskall selv.

## Installer i et fagsystem

Pakken distribueres som en versjonert tarball fra Navs CDN, ikke fra et
npm-register. Per 04.12.26 er versjon `0.1.1` publisert på dev-CDN:

```sh
npm install --save-exact https://cdn.nav.no/personoversikt/midlertidig-tilgang-skjema/dev/0.1.1/navikt-midlertidig-tilgang-skjema-0.1.1.tgz
```

Med pnpm:

```sh
pnpm add --save-exact https://cdn.nav.no/personoversikt/midlertidig-tilgang-skjema/dev/0.1.1/navikt-midlertidig-tilgang-skjema-0.1.1.tgz
```

For produksjon brukes tilsvarende URL med `/prod/`.

URL-en låser versjonen. Sjekk inn både pakkereferansen og låsefilen.
Pakken installeres med fagsystemets øvrige avhengigheter, ikke fra CDN mens
applikasjonen kjører. Backend trenger ingen avhengighet til pakken.

React, Aksel og CSS følger med. Fagsystemet trenger ikke bruke samme
frontendrammeverk eller samme React- og Aksel-versjon. Komponenten bruker åpen
Shadow DOM og trenger ingen separat CSS-import.

## Bygg inn skjemaet

Tilby «Be om tilgang» bare når egen backend har bekreftet at avslaget for personen
kan overstyres, og at den ansatte har nødvendige søkerettigheter.
En feil under denne kontrollen skal vises som en feil, ikke tolkes som tillatelse.
Kontrollen erstatter ikke backendens autorisasjon ved innsending.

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

| Property               | Bruk                                                      |
| ---------------------- | --------------------------------------------------------- |
| `brukerId: string`     | Personen forespørselen gjelder. Oppdater ved personbytte. |
| `onSubmit: Innsending` | Funksjonen som sender til egen backend.                   |
| `open: boolean`        | Åpner eller lukker dialogen. Standard er `false`.         |

Lytt direkte på `enkelttilgang-opprettet` og eventuelt `enkelttilgang-lukket`.

**Opprettet-hendelsen er ikke en tilgangsbeslutning.** Innhent en ny beslutning
før beskyttet personinnhold vises. Suksessdialogen blir stående. Fagsystemet
bestemmer når en ny kontroll kjøres, og styrer videre navigasjon og lukking.

Personbytte og lukking tømmer skjemafeltene og avbryter ventende kall.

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
