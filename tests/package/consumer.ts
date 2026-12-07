import {
  MidlertidigTilgangSkjema,
  registerMidlertidigTilgangSkjema,
  type Innsending,
  type Innsendingsforesporsel,
  type Innsendingsresultat,
  type Suksesshandling,
  type Varighet,
} from '@navikt/midlertidig-tilgang-skjema';

declare global {
  interface Window {
    __packageReady: boolean;
    __packageRequest?: Innsendingsforesporsel;
    __packageCreated: number;
    __packageClosed: number;
    __packageEventHasDetail?: boolean;
    __packageSuccessActionStates: boolean[];
  }
}

registerMidlertidigTilgangSkjema();
registerMidlertidigTilgangSkjema();
const form = document.createElement('midlertidig-tilgang-skjema');
if (!(form instanceof MidlertidigTilgangSkjema)) {
  throw new Error('Elementet ble ikke registrert.');
}

const submit: Innsending = async (request, { signal }) => {
  if (!(signal instanceof AbortSignal)) {
    throw new Error('Innsendingen mangler AbortSignal.');
  }
  const duration: Varighet = request.varighet;
  if (duration.type !== 'ut-dagen') {
    throw new Error('Uventet varighet.');
  }
  window.__packageRequest = request;
  const result: Innsendingsresultat = { status: 'opprettet' };
  return result;
};
form.brukerId = '00000000000';
form.onSubmit = submit;
window.__packageCreated = 0;
window.__packageClosed = 0;
window.__packageSuccessActionStates = [];
const successAction: Suksesshandling = {
  tekst: 'Lukk og last siden på nytt',
  onClick: () => {
    window.__packageSuccessActionStates.push(form.open);
  },
};
form.suksesshandling = successAction;
form.addEventListener('enkelttilgang-opprettet', (event) => {
  window.__packageCreated += 1;
  window.__packageEventHasDetail = 'detail' in event && event.detail !== null && event.detail !== undefined;
});
form.addEventListener('enkelttilgang-lukket', () => {
  window.__packageClosed += 1;
});
document.body.append(form);
document.querySelector('#open')?.addEventListener('click', () => {
  form.open = true;
});
window.__packageReady = true;
