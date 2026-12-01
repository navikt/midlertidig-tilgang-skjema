import '@navikt/ds-css/dist/global/reset.css';
import '@navikt/ds-css/dist/global/tokens.css';
import './style.css';
import '../src/index';
import type { MidlertidigTilgangSkjema } from '../src';

type OnSubmit = NonNullable<MidlertidigTilgangSkjema['onSubmit']>;
type SubmitResult = Awaited<ReturnType<OnSubmit>>;
type DemoMode = 'success' | 'validation' | 'error' | 'unknown' | 'reject' | 'missing' | 'slow';

const app = document.querySelector<HTMLDivElement>('#app');

if (!app) {
  throw new Error('Demo-appen mangler et monteringspunkt.');
}

const main = document.createElement('main');
main.className = 'demo';

const title = document.createElement('h1');
title.textContent = 'Demo: enkelttilgang';

const warning = document.createElement('p');
warning.className = 'demo__warning';
warning.setAttribute('role', 'status');
warning.textContent = 'Kun demo. Ingen tilgang blir opprettet.';

const intro = document.createElement('p');
intro.className = 'demo__intro';
intro.textContent = 'Her kan du prøve skjemaet med et simulert svar. Ingen data sendes til en tjeneste.';

const panel = document.createElement('section');
panel.className = 'demo__panel';
panel.setAttribute('aria-labelledby', 'demo-panel-title');

const panelTitle = document.createElement('h2');
panelTitle.id = 'demo-panel-title';
panelTitle.textContent = 'Ikke tilgang til bruker';

const explanation = document.createElement('p');
explanation.textContent = 'Du har ikke tilgang til denne brukeren. Be om midlertidig tilgang for å fortsette.';

const controls = document.createElement('div');
controls.className = 'demo__controls';

const modeLabel = document.createElement('label');
modeLabel.htmlFor = 'demo-mode';
modeLabel.textContent = 'Simulert svar';

const modeSelect = document.createElement('select');
modeSelect.id = 'demo-mode';
modeSelect.className = 'demo__select';

const modes: { value: DemoMode; label: string }[] = [
  { value: 'success', label: 'Opprettet' },
  { value: 'validation', label: 'Valideringsfeil' },
  { value: 'error', label: 'Teknisk feil' },
  { value: 'unknown', label: 'Ukjent resultat' },
  { value: 'reject', label: 'Avvist Promise' },
  { value: 'missing', label: 'Manglende innsendingsfunksjon' },
  { value: 'slow', label: 'Forsinket svar' },
];

for (const mode of modes) {
  const option = document.createElement('option');
  option.value = mode.value;
  option.textContent = mode.label;
  modeSelect.append(option);
}

const openButton = document.createElement('button');
openButton.type = 'button';
openButton.className = 'demo__button';
openButton.textContent = 'Be om tilgang';

const switchPersonButton = document.createElement('button');
switchPersonButton.type = 'button';
switchPersonButton.className = 'demo__secondary-button';
switchPersonButton.textContent = 'Bytt demoperson';

const status = document.createElement('p');
status.className = 'demo__status';
status.setAttribute('aria-live', 'polite');
status.textContent = 'Demonstrasjonen er klar.';

const skjema = document.createElement('midlertidig-tilgang-skjema') as MidlertidigTilgangSkjema;
skjema.open = false;
skjema.brukerId = '00000000000';

let personIndex = 0;
const demoPersoner = ['00000000000', '22222222222'];

const waitForMock = (signal: AbortSignal, delayMs: number): Promise<void> =>
  new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new DOMException('Innsendingen ble avbrutt.', 'AbortError'));
      return;
    }

    const timer = window.setTimeout(() => {
      cleanup();
      resolve();
    }, delayMs);

    const handleAbort = () => {
      cleanup();
      reject(new DOMException('Innsendingen ble avbrutt.', 'AbortError'));
    };

    const cleanup = () => {
      window.clearTimeout(timer);
      signal.removeEventListener('abort', handleAbort);
    };

    signal.addEventListener('abort', handleAbort, { once: true });
  });

const simulateSubmit =
  (mode: DemoMode): OnSubmit =>
  async (foresporsel, { signal }) => {
    void foresporsel;
    await waitForMock(signal, mode === 'slow' ? 1000 : 300);
    if (signal.aborted) {
      throw new DOMException('Innsendingen ble avbrutt.', 'AbortError');
    }

    if (mode === 'reject') {
      throw new Error('Simulert avvist innsending.');
    }

    if (mode === 'missing') {
      throw new Error('Innsendingsfunksjonen er ikke konfigurert.');
    }

    const results: Record<Exclude<DemoMode, 'reject' | 'missing' | 'slow'>, SubmitResult> = {
      success: { status: 'opprettet' },
      validation: { status: 'valideringsfeil', felter: ['begrunnelse'] },
      error: { status: 'teknisk-feil' },
      unknown: { status: 'ukjent' },
    };

    return mode === 'slow' ? results.success : results[mode];
  };

openButton.addEventListener('click', () => {
  const mode = modeSelect.value as DemoMode;
  skjema.onSubmit = mode === 'missing' ? undefined : simulateSubmit(mode);
  status.textContent = 'Skjemaet er åpnet.';
  skjema.open = true;
});

switchPersonButton.addEventListener('click', () => {
  personIndex = (personIndex + 1) % demoPersoner.length;
  skjema.brukerId = demoPersoner[personIndex];
});

skjema.addEventListener('enkelttilgang-opprettet', () => {
  status.textContent = 'Mockinnsending fullført. Ingen tilgang er opprettet.';
});

skjema.addEventListener('enkelttilgang-lukket', () => {
  status.textContent = 'Skjemaet ble lukket.';
});

controls.append(modeLabel, modeSelect, openButton, switchPersonButton);
panel.append(panelTitle, explanation, controls, status, skjema);
main.append(title, warning, intro, panel);
app.append(main);
