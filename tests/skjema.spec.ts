import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import type { Suksesshandling } from '../src/types.js';

type TestRequest = {
  brukerId: string;
  begrunnelse: string;
  varighet: { type: 'ut-dagen' } | { type: 'tre-dager' } | { type: 'egendefinert'; tilDato: string };
};

type TestResult =
  | { status: 'opprettet' }
  | { status: 'teknisk-feil' }
  | { status: 'ukjent' }
  | {
      status: 'valideringsfeil';
      felter: ('begrunnelse' | 'varighet' | 'dato')[];
    };

type TestForm = HTMLElement & {
  brukerId: string;
  open: boolean;
  onSubmit?: (request: TestRequest, options: { signal: AbortSignal }) => Promise<TestResult>;
  suksesshandling?: Suksesshandling;
};

declare global {
  interface Window {
    __testRequests: TestRequest[];
    __testSignals: AbortSignal[];
    __testCreatedCount: number;
    __resolveTestSubmit?: (result: TestResult) => void;
    __testSuccessActionStates: boolean[];
    __testActionEvents: string[];
  }
}

const runtimeErrors = new WeakMap<Page, string[]>();

test.beforeEach(async ({ page }) => {
  const errors: string[] = [];
  runtimeErrors.set(page, errors);
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
});

test.afterEach(({ page }) => {
  expect(runtimeErrors.get(page) ?? []).toEqual([]);
});

async function openForm(page: Page) {
  await page.getByRole('button', { name: 'Be om tilgang' }).click();
  const dialog = page.getByRole('dialog', { name: 'Enkelttilgang' });
  await expect(dialog).toBeVisible();
  return dialog;
}

async function fillValidForm(dialog: ReturnType<Page['getByRole']>, duration = 'Ut dagen') {
  await dialog.getByLabel('Hvorfor trenger du tilgang til brukeren?').fill('  Testbegrunnelse for tilgang.  ');
  await dialog.getByRole('radio', { name: duration }).check();
}

async function installSubmit(page: Page, result: unknown = { status: 'opprettet' }) {
  await page.evaluate((response) => {
    const form = document.querySelector('midlertidig-tilgang-skjema') as TestForm | null;
    if (!form) {
      throw new Error('Skjemaet ble ikke funnet.');
    }

    window.__testRequests = [];
    window.__testSignals = [];
    window.__testCreatedCount = 0;
    form.addEventListener('enkelttilgang-opprettet', () => {
      window.__testCreatedCount += 1;
    });
    form.onSubmit = async (request, { signal }) => {
      window.__testRequests.push(request);
      window.__testSignals.push(signal);
      return response as TestResult;
    };
  }, result);
}

async function installDeferredSubmit(page: Page) {
  await page.evaluate(() => {
    const form = document.querySelector('midlertidig-tilgang-skjema') as TestForm | null;
    if (!form) {
      throw new Error('Skjemaet ble ikke funnet.');
    }

    window.__testRequests = [];
    window.__testSignals = [];
    window.__testCreatedCount = 0;
    window.__resolveTestSubmit = undefined;
    form.addEventListener('enkelttilgang-opprettet', () => {
      window.__testCreatedCount += 1;
    });
    form.onSubmit = async (request, { signal }) => {
      window.__testRequests.push(request);
      window.__testSignals.push(signal);
      return new Promise((resolve) => {
        window.__resolveTestSubmit = resolve;
      }) as Promise<TestResult>;
    };
  });
}

test('validerer tom innsending uten feilsammendrag og sender trimmet payload', async ({ page }, testInfo) => {
  const dialog = await openForm(page);
  await installSubmit(page);

  await page.screenshot({
    path: testInfo.outputPath('skjema-desktop.png'),
    fullPage: true,
  });
  await dialog.getByRole('button', { name: 'Be om tilgang' }).click();
  await expect(dialog.getByText('Du må rette disse feilene før du kan fortsette')).toHaveCount(0);
  const duration = dialog.getByRole('radio', { name: 'Ut dagen' });
  const reasonError = 'Skriv en begrunnelse på mellom 10 og 255 tegn.';
  await expect(duration).toBeFocused();
  await expect(duration).toHaveAccessibleDescription('Velg hvor lenge du trenger tilgang.');
  await expect(dialog.getByText(reasonError)).toBeVisible();
  const reason = dialog.getByLabel('Hvorfor trenger du tilgang til brukeren?');
  await expect(reason).toHaveAccessibleDescription(new RegExp(reasonError));
  await fillValidForm(dialog);
  const logginformasjon = await page.evaluate(() => {
    const host = document.querySelector('midlertidig-tilgang-skjema');
    const shadow = host?.shadowRoot;
    const paragraph = shadow?.querySelector('.tilgang-logginformasjon');
    if (!shadow || !(paragraph instanceof HTMLElement)) {
      throw new Error('Logginformasjonen ble ikke funnet.');
    }

    const neutralText = document.createElement('span');
    neutralText.style.color = 'var(--ax-text-neutral)';
    shadow.append(neutralText);
    const expectedColor = getComputedStyle(neutralText).color;
    neutralText.remove();
    return { actualColor: getComputedStyle(paragraph).color, expectedColor };
  });
  expect(logginformasjon.actualColor).toBe(logginformasjon.expectedColor);
  await dialog.getByRole('button', { name: 'Be om tilgang' }).click();

  const receipt = dialog.getByRole('status');
  await expect(receipt).toContainText('Midlertidig tilgang er opprettet. Du kan nå prøve å åpne brukeren igjen.');
  await expect(receipt).toBeVisible();
  await expect(receipt).toBeFocused();
  await expect(dialog.getByRole('alert')).toHaveCount(0);
  await expect(dialog.getByRole('button', { name: 'Lukk' }).last()).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate(() => ({
        requests: window.__testRequests,
        createdCount: window.__testCreatedCount,
      })),
    )
    .toEqual({
      requests: [
        {
          brukerId: '00000000000',
          begrunnelse: 'Testbegrunnelse for tilgang.',
          varighet: { type: 'ut-dagen' },
        },
      ],
      createdCount: 1,
    });

  await dialog.getByRole('button', { name: 'Lukk', exact: true }).last().click();
  await expect(dialog).toHaveCount(0);
  expect(await page.evaluate(() => window.__testCreatedCount)).toBe(1);
});

test.describe('valgfri suksesshandling', () => {
  const actionText = 'Lukk og last siden på nytt';

  async function configureSuccessAction(page: Page) {
    await page.evaluate((tekst) => {
      const form = document.querySelector('midlertidig-tilgang-skjema') as TestForm | null;
      if (!form) {
        throw new Error('Skjemaet ble ikke funnet.');
      }
      window.__testSuccessActionStates = [];
      window.__testActionEvents = [];
      form.addEventListener('enkelttilgang-opprettet', () => window.__testActionEvents.push('opprettet'));
      form.addEventListener('enkelttilgang-lukket', () => window.__testActionEvents.push('lukket'));
      form.suksesshandling = {
        tekst,
        onClick: () => {
          window.__testSuccessActionStates.push(form.open);
          window.__testActionEvents.push('handling');
        },
      };
    }, actionText);
  }

  test('lukker før callback og varsler én gang, også ved dobbeltaktivering og opprydding ved lukking', async ({
    page,
  }) => {
    const dialog = await openForm(page);
    await installDeferredSubmit(page);
    await configureSuccessAction(page);
    const action = dialog.getByRole('button', { name: actionText, exact: true });
    await expect(action).toHaveCount(0);
    await fillValidForm(dialog);
    await dialog.getByRole('button', { name: 'Be om tilgang' }).click();
    await expect.poll(() => page.evaluate(() => window.__testRequests.length)).toBe(1);
    await expect(action).toHaveCount(0);
    await page.evaluate(() => {
      const form = document.querySelector('midlertidig-tilgang-skjema') as TestForm | null;
      if (!form) {
        throw new Error('Skjemaet ble ikke funnet.');
      }
      form.addEventListener('enkelttilgang-lukket', () => {
        form.suksesshandling = undefined;
      });
      window.__resolveTestSubmit?.({ status: 'opprettet' });
    });
    await expect(action).toBeVisible();
    expect(await page.evaluate(() => window.__testSuccessActionStates)).toEqual([]);
    expect(await page.evaluate(() => window.__testCreatedCount)).toBe(1);

    await action.evaluate((button) => {
      if (!(button instanceof HTMLButtonElement)) {
        throw new Error('Suksessknappen ble ikke funnet.');
      }
      button.click();
      button.click();
    });

    await expect(dialog).toHaveCount(0);
    expect(await page.evaluate(() => window.__testSuccessActionStates)).toEqual([false]);
    expect(await page.evaluate(() => window.__testActionEvents)).toEqual(['opprettet', 'lukket', 'handling']);
    expect(await page.evaluate(() => window.__testCreatedCount)).toBe(1);
  });

  for (const closing of ['lukkekryss', 'Escape', 'open=false', 'personbytte', 'avmontering'] as const) {
    test(`${closing} etter opprettelse utløser ikke suksesshandlingen`, async ({ page }) => {
      const dialog = await openForm(page);
      await installSubmit(page);
      await configureSuccessAction(page);
      await fillValidForm(dialog);
      await dialog.getByRole('button', { name: 'Be om tilgang' }).click();
      await expect(dialog.getByRole('button', { name: actionText })).toBeVisible();

      if (closing === 'lukkekryss') {
        await dialog.getByRole('button', { name: 'Lukk', exact: true }).click();
      } else if (closing === 'Escape') {
        await page.keyboard.press('Escape');
      } else {
        await page.evaluate((method) => {
          const form = document.querySelector('midlertidig-tilgang-skjema') as TestForm | null;
          if (!form) {
            throw new Error('Skjemaet ble ikke funnet.');
          }
          if (method === 'open=false') {
            form.open = false;
          } else if (method === 'personbytte') {
            form.brukerId = '11111111111';
          } else {
            form.remove();
          }
        }, closing);
      }

      if (closing === 'personbytte') {
        await expect(dialog.getByRole('textbox', { name: 'Bruker', exact: true })).toHaveValue('11111111111');
        await expect(dialog.getByRole('button', { name: actionText })).toHaveCount(0);
      } else {
        await expect(dialog).toHaveCount(0);
      }
      await expect
        .poll(() => page.evaluate(() => window.__testActionEvents))
        .toEqual(closing === 'personbytte' || closing === 'avmontering' ? ['opprettet'] : ['opprettet', 'lukket']);
      expect(await page.evaluate(() => window.__testSuccessActionStates)).toEqual([]);
      expect(await page.evaluate(() => window.__testCreatedCount)).toBe(1);
    });
  }

  test('Avbryt utløser ikke handlingen, og undefined gjenoppretter vanlig Lukk', async ({ page }) => {
    let dialog = await openForm(page);
    await installSubmit(page);
    await configureSuccessAction(page);
    await dialog.getByRole('button', { name: 'Avbryt' }).click();
    await expect(dialog).toHaveCount(0);
    expect(await page.evaluate(() => window.__testSuccessActionStates)).toEqual([]);

    dialog = await openForm(page);
    await page.evaluate(() => {
      const form = document.querySelector('midlertidig-tilgang-skjema') as TestForm | null;
      if (!form) {
        throw new Error('Skjemaet ble ikke funnet.');
      }
      form.suksesshandling = undefined;
    });
    await fillValidForm(dialog);
    await dialog.getByRole('button', { name: 'Be om tilgang' }).click();
    await expect(dialog.getByRole('status')).toBeVisible();
    await expect(dialog.getByRole('button', { name: actionText })).toHaveCount(0);
    await dialog.getByRole('button', { name: 'Lukk', exact: true }).last().click();
    await expect(dialog).toHaveCount(0);
    expect(await page.evaluate(() => window.__testSuccessActionStates)).toEqual([]);
  });

  for (const status of ['teknisk-feil', 'ukjent'] as const) {
    test(`tilbyr ikke suksesshandlingen ved ${status}`, async ({ page }) => {
      const dialog = await openForm(page);
      await installSubmit(page, { status });
      await configureSuccessAction(page);
      await fillValidForm(dialog);
      await dialog.getByRole('button', { name: 'Be om tilgang' }).click();
      await expect(dialog.getByRole('alert')).toBeVisible();
      await expect(dialog.getByRole('button', { name: actionText })).toHaveCount(0);
      expect(await page.evaluate(() => window.__testSuccessActionStates)).toEqual([]);
    });
  }

  test('avviser konfigurasjon uten knappetekst eller callback', async ({ page }) => {
    await openForm(page);
    const rejected = await page.evaluate(() => {
      const form = document.querySelector('midlertidig-tilgang-skjema');
      if (!form) {
        throw new Error('Skjemaet ble ikke funnet.');
      }
      return [{ tekst: ' ', onClick: () => {} }, { tekst: 'Fortsett' }].map((config) => {
        try {
          Reflect.set(form, 'suksesshandling', config);
          return false;
        } catch (error) {
          if (!(error instanceof TypeError)) {
            throw error;
          }
          return true;
        }
      });
    });
    expect(rejected).toEqual([true, true]);
  });
});

test('beholder fokus i begrunnelsesfeltet mens varighetsfeilen gjenstår', async ({ page }) => {
  const dialog = await openForm(page);
  await installSubmit(page);

  await dialog.getByRole('button', { name: 'Be om tilgang' }).click();
  const duration = dialog.getByRole('radio', { name: 'Ut dagen' });
  await expect(duration).toBeFocused();
  await expect(duration).toHaveAccessibleDescription('Velg hvor lenge du trenger tilgang.');

  const reason = dialog.getByLabel('Hvorfor trenger du tilgang til brukeren?');
  await reason.focus();
  await expect(reason).toBeFocused();
  await reason.fill('kort');

  await expect(reason).toHaveValue('kort');
  await expect(reason).toBeFocused();
  await expect(duration).toHaveAccessibleDescription('Velg hvor lenge du trenger tilgang.');

  await duration.check();
  await dialog.getByRole('button', { name: 'Be om tilgang' }).click();
  await expect(reason).toBeFocused();
  await expect(reason).toHaveAccessibleDescription(/Skriv en begrunnelse på mellom 10 og 255 tegn\./);
});

test('avviser egendefinert dato utenfor grensene, også etter en gyldig dato', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-01-30T12:00:00Z'));
  await page.goto('/');
  const dialog = await openForm(page);
  await installSubmit(page);
  await fillValidForm(dialog, 'Egendefinert');
  const date = dialog.getByLabel('Til og med');

  await date.fill('31.01.2026');
  await date.press('Tab');
  await expect(date).toHaveValue('31.01.2026');
  await date.fill('30.01.2026');
  await date.press('Tab');
  await dialog.getByRole('button', { name: 'Be om tilgang' }).click();
  await expect(date).toHaveAttribute('aria-invalid', 'true');
  await expect(date).toHaveAccessibleDescription('Velg en dato fra i morgen og opptil tre måneder frem.');
  await expect.poll(() => page.evaluate(() => window.__testRequests.length)).toBe(0);

  await date.fill('01.05.2026');
  await date.press('Tab');
  await dialog.getByRole('button', { name: 'Be om tilgang' }).click();
  await expect.poll(() => page.evaluate(() => window.__testRequests.length)).toBe(0);
  await expect(date).toHaveAttribute('aria-invalid', 'true');
  await expect(date).toHaveAccessibleDescription('Velg en dato fra i morgen og opptil tre måneder frem.');

  await date.fill('30.04.2026');
  await date.press('Tab');
  await expect(date).not.toHaveAttribute('aria-invalid', 'true');
  await expect(dialog.getByText('Velg en dato fra i morgen og opptil tre måneder frem.')).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Be om tilgang' }).click();
  await expect(dialog.getByRole('status')).toContainText(
    'Midlertidig tilgang er opprettet. Du kan nå prøve å åpne brukeren igjen.',
  );
  await expect
    .poll(() => page.evaluate(() => window.__testRequests))
    .toEqual([
      {
        brukerId: '00000000000',
        begrunnelse: 'Testbegrunnelse for tilgang.',
        varighet: { type: 'egendefinert', tilDato: '2026-04-30' },
      },
    ]);
});

for (const duration of ['Ut dagen', '3 dager']) {
  test(`viser serverens datofeil ved ${duration} og fokuserer varighetsvalget`, async ({ page }) => {
    const dialog = await openForm(page);
    await installSubmit(page, { status: 'valideringsfeil', felter: ['dato'] });
    await fillValidForm(dialog, duration);
    await dialog.getByRole('button', { name: 'Be om tilgang' }).click();

    const message = 'Varigheten ble ikke godkjent. Velg hvor lenge du trenger tilgang på nytt.';
    await expect(dialog.getByText(message)).toBeVisible();
    await expect(dialog.getByRole('radio', { name: 'Ut dagen' })).toBeFocused();
    await expect(dialog.getByRole('radio', { name: duration })).toHaveAccessibleDescription(message);
    await expect(dialog.getByLabel('Til og med')).toHaveCount(0);

    await dialog.getByRole('radio', { name: duration === 'Ut dagen' ? '3 dager' : 'Ut dagen' }).check();
    await expect(dialog.getByText(message)).toHaveCount(0);
  });
}

for (const correction of ['skriving', 'kalendervalg']) {
  test(`fjerner serverens datofeil etter gyldig ${correction}`, async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-01-30T12:00:00Z'));
    const dialog = await openForm(page);
    await installSubmit(page, { status: 'valideringsfeil', felter: ['dato'] });
    await fillValidForm(dialog, 'Egendefinert');
    const date = dialog.getByLabel('Til og med');
    await date.fill('02.02.2026');
    await dialog.getByRole('button', { name: 'Be om tilgang' }).click();
    await expect(date).toBeFocused();
    await expect(date).toHaveAttribute('aria-invalid', 'true');

    if (correction === 'skriving') {
      await date.fill('03.02.2026');
    } else {
      await dialog.getByRole('button', { name: 'Åpne datovelger' }).click();
      await dialog
        .getByRole('dialog', { name: 'Velg dato' })
        .getByRole('button', { name: 'tirsdag 3', exact: true })
        .click();
    }

    await expect(date).not.toHaveAttribute('aria-invalid', 'true');
    await expect(dialog.getByText('Velg en dato fra i morgen og opptil tre måneder frem.')).toHaveCount(0);
  });
}

test.describe('dialog over midnatt i Oslo', () => {
  test.use({ timezoneId: 'America/Los_Angeles' });

  test('avviser en dato som har blitt dagens dato', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-01-31T22:59:00Z'));
    const dialog = await openForm(page);
    await installSubmit(page);
    await fillValidForm(dialog, 'Egendefinert');
    const date = dialog.getByLabel('Til og med');
    await date.fill('01.02.2026');
    await expect(date).not.toHaveAttribute('aria-invalid', 'true');

    await page.clock.setFixedTime(new Date('2026-01-31T23:01:00Z'));
    await dialog.getByRole('button', { name: 'Be om tilgang' }).click();
    await expect(date).toBeFocused();
    await expect(date).toHaveAttribute('aria-invalid', 'true');
    expect(await page.evaluate(() => window.__testRequests)).toEqual([]);
    await date.fill('02.02.2026');
    await expect(date).not.toHaveAttribute('aria-invalid', 'true');
  });

  test('godtar en dato som har kommet innenfor øvre grense ved månedsskiftet', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-01-31T22:59:00Z'));
    const dialog = await openForm(page);
    await installSubmit(page);
    await fillValidForm(dialog, 'Egendefinert');
    const date = dialog.getByLabel('Til og med');
    await date.fill('01.05.2026');
    await expect(date).toHaveAttribute('aria-invalid', 'true');

    await page.clock.setFixedTime(new Date('2026-01-31T23:01:00Z'));
    await dialog.getByRole('button', { name: 'Be om tilgang' }).click();
    await expect(dialog.getByRole('status')).toContainText('Midlertidig tilgang er opprettet.');
    expect(await page.evaluate(() => window.__testRequests[0]?.varighet)).toEqual({
      type: 'egendefinert',
      tilDato: '2026-05-01',
    });
  });
});

const responseCases: {
  name: string;
  response?: unknown;
  reject?: boolean;
  alert: string;
  alertBody?: string;
  locked: boolean;
  fieldError?: string;
}[] = [
  {
    name: 'teknisk feil',
    response: { status: 'teknisk-feil' },
    alert: 'Vi kunne ikke registrere forespørselen',
    alertBody: 'Prøv igjen om litt.',
    locked: false,
  },
  {
    name: 'backendfeltfeil',
    response: { status: 'valideringsfeil', felter: ['begrunnelse'] },
    alert: 'Skriv en begrunnelse på mellom 10 og 255 tegn.',
    fieldError: 'Skriv en begrunnelse på mellom 10 og 255 tegn.',
    locked: false,
  },
  {
    name: 'ukjent resultat',
    response: { status: 'ukjent' },
    alert: 'Vi vet ikke om du har fått tilgang',
    alertBody: 'Lukk dette vinduet og prøv å åpne brukeren igjen før du ber om tilgang på nytt.',
    locked: true,
  },
  {
    name: 'avvist innsending',
    reject: true,
    alert: 'Vi vet ikke om du har fått tilgang',
    alertBody: 'Lukk dette vinduet og prøv å åpne brukeren igjen før du ber om tilgang på nytt.',
    locked: true,
  },
  {
    name: 'ugyldig resultat',
    response: { status: 'ikke-et-resultat' },
    alert: 'Vi vet ikke om du har fått tilgang',
    alertBody: 'Lukk dette vinduet og prøv å åpne brukeren igjen før du ber om tilgang på nytt.',
    locked: true,
  },
];

for (const testCase of responseCases) {
  test(`viser riktig feilstatus for ${testCase.name}`, async ({ page }) => {
    const dialog = await openForm(page);
    await fillValidForm(dialog);
    await page.evaluate(
      ({ response, reject }) => {
        const form = document.querySelector('midlertidig-tilgang-skjema') as TestForm | null;
        if (!form) {
          throw new Error('Skjemaet ble ikke funnet.');
        }
        window.__testRequests = [];
        form.onSubmit = async (request) => {
          window.__testRequests.push(request);
          if (reject) {
            throw new Error('Syntetisk innsending feilet.');
          }
          return response as TestResult;
        };
      },
      { response: testCase.response, reject: testCase.reject ?? false },
    );

    const submit = dialog.getByRole('button', { name: 'Be om tilgang' });
    await submit.click();
    if (testCase.fieldError) {
      const reason = dialog.getByLabel('Hvorfor trenger du tilgang til brukeren?');
      await expect(reason).toBeFocused();
      await expect(reason).toHaveAttribute('aria-invalid', 'true');
      await expect(reason).toHaveAccessibleDescription(new RegExp(testCase.fieldError));
      await expect(dialog.getByText('Du må rette disse feilene før du kan fortsette')).toHaveCount(0);
      await expect(dialog.getByRole('link', { name: testCase.fieldError })).toHaveCount(0);
      await expect(dialog.getByRole('alert')).toHaveCount(0);
    } else {
      await expect(dialog.getByRole('alert').filter({ hasText: testCase.alert }).first()).toContainText(testCase.alert);
      if (testCase.alertBody) {
        await expect(dialog.getByRole('alert').filter({ hasText: testCase.alert }).first()).toContainText(
          testCase.alertBody,
        );
      }
    }
    if (testCase.locked) {
      await expect(submit).toBeDisabled();
    } else {
      await expect(submit).toBeEnabled();
    }
    await expect.poll(() => page.evaluate(() => window.__testRequests.length)).toBe(1);
  });
}

test('viser forståelige meldinger når innsending eller brukeropplysninger mangler', async ({ page }) => {
  await page.getByLabel('Simulert svar').selectOption('missing');
  const dialog = await openForm(page);
  await expect(dialog.getByRole('alert')).toContainText('Du kan ikke be om tilgang akkurat nå');
  await expect(dialog.getByRole('alert')).toContainText('Lukk dette vinduet og prøv igjen senere.');
  await expect(dialog.getByRole('button', { name: 'Be om tilgang' })).toBeDisabled();
  await expect(dialog.getByRole('status').filter({ hasText: 'Midlertidig tilgang er opprettet' })).toHaveCount(0);

  await page.evaluate(() => {
    const form = document.querySelector('midlertidig-tilgang-skjema') as TestForm | null;
    if (!form) {
      throw new Error('Skjemaet ble ikke funnet.');
    }
    form.brukerId = '';
    form.onSubmit = async () => ({ status: 'opprettet' });
  });
  await expect(dialog.getByRole('alert')).toContainText(
    'Vi mangler opplysninger om hvem du trenger tilgang til. Lukk dette vinduet og søk opp brukeren på nytt.',
  );
});

test('hindrer dobbel innsending mens forespørselen venter', async ({ page }) => {
  const dialog = await openForm(page);
  await installDeferredSubmit(page);
  await fillValidForm(dialog);
  const submit = dialog.getByRole('button', { name: 'Be om tilgang' });
  await submit.click();
  await expect(submit).toBeDisabled();
  await submit.click({ force: true });
  await dialog.locator('form').evaluate((form) => {
    if (!(form instanceof HTMLFormElement)) {
      throw new Error('Skjemaet ble ikke funnet.');
    }
    form.requestSubmit();
  });
  await expect.poll(() => page.evaluate(() => window.__testRequests.length)).toBe(1);

  await page.evaluate(() => {
    window.__resolveTestSubmit?.({ status: 'opprettet' });
  });
  await expect(dialog.getByRole('status')).toContainText(
    'Midlertidig tilgang er opprettet. Du kan nå prøve å åpne brukeren igjen.',
  );
  expect(await page.evaluate(() => window.__testCreatedCount)).toBe(1);
});

test('lukking avbryter innsending, tømmer skjemaet og returnerer fokus', async ({ page }) => {
  const opener = page.getByRole('button', { name: 'Be om tilgang' });
  const dialog = await openForm(page);
  await installDeferredSubmit(page);
  await fillValidForm(dialog);
  await dialog.getByRole('button', { name: 'Be om tilgang' }).click();
  await expect.poll(() => page.evaluate(() => window.__testSignals.length)).toBe(1);
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => window.__testSignals[0]?.aborted)).toBe(true);
  await expect(opener).toBeFocused();

  const reopened = await openForm(page);
  await expect(reopened.getByLabel('Hvorfor trenger du tilgang til brukeren?')).toHaveValue('');
  await expect(reopened).not.toContainText('Testbegrunnelse for tilgang.');
});

test('ignorerer svar fra tidligere bruker når innsendingen ikke følger abort', async ({ page }) => {
  const dialog = await openForm(page);
  await installDeferredSubmit(page);
  await fillValidForm(dialog);
  await dialog.getByRole('button', { name: 'Be om tilgang' }).click();
  await expect.poll(() => page.evaluate(() => window.__testRequests.length)).toBe(1);

  await page.evaluate(() => {
    const form = document.querySelector('midlertidig-tilgang-skjema') as TestForm | null;
    if (!form) {
      throw new Error('Skjemaet ble ikke funnet.');
    }
    form.brukerId = '22222222222';
  });
  await expect(dialog.getByLabel('Bruker', { exact: true })).toHaveValue('22222222222');
  await expect.poll(() => page.evaluate(() => window.__testSignals[0]?.aborted)).toBe(true);
  await page.evaluate(() => {
    window.__resolveTestSubmit?.({ status: 'opprettet' });
  });
  await expect(dialog.getByRole('status').filter({ hasText: 'Midlertidig tilgang er opprettet' })).toHaveCount(0);
  await expect(dialog.getByLabel('Hvorfor trenger du tilgang til brukeren?')).toHaveValue('');
  expect(await page.evaluate(() => window.__testCreatedCount)).toBe(0);
});

test('frakobling og ny tilkobling gir en ny tom økt', async ({ page }) => {
  await openForm(page);
  await installDeferredSubmit(page);
  const dialog = page.getByRole('dialog', { name: 'Enkelttilgang' });
  await fillValidForm(dialog);
  await dialog.getByRole('button', { name: 'Be om tilgang' }).click();
  await page.evaluate(() => {
    const form = document.querySelector('midlertidig-tilgang-skjema') as TestForm | null;
    if (!form) {
      throw new Error('Skjemaet ble ikke funnet.');
    }
    form.remove();
    document.querySelector('.demo__panel')?.append(form);
    form.brukerId = '00000000000';
    form.open = true;
  });
  await expect.poll(() => page.evaluate(() => window.__testSignals[0]?.aborted)).toBe(true);
  const remounted = page.getByRole('dialog', { name: 'Enkelttilgang' });
  await expect(remounted).toBeVisible();
  await expect(remounted.getByLabel('Hvorfor trenger du tilgang til brukeren?')).toHaveValue('');
  await expect(remounted).not.toContainText('Testbegrunnelse for tilgang.');
});

test.describe('tilgjengelighet og smal visning', () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test('holder tastaturfokus i skjemaet i begge retninger', async ({ page }) => {
    const dialog = await openForm(page);
    const close = dialog.getByRole('button', { name: 'Lukk', exact: true });
    const submit = dialog.getByRole('button', { name: 'Be om tilgang' });

    await submit.focus();
    await expect(submit).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(close).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(submit).toBeFocused();
  });

  test('hopper over deaktivert innsendingsknapp ved fokusløkken', async ({ page }) => {
    await page.getByLabel('Simulert svar').selectOption('missing');
    const dialog = await openForm(page);
    const close = dialog.getByRole('button', { name: 'Lukk', exact: true });
    const cancel = dialog.getByRole('button', { name: 'Avbryt', exact: true });
    await expect(dialog.getByRole('button', { name: 'Be om tilgang' })).toBeDisabled();

    await cancel.focus();
    await page.keyboard.press('Tab');
    await expect(close).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(cancel).toBeFocused();
  });

  test('kobler datovelgeren til knappen, returnerer fokus og sender valgt dato', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-01-30T12:00:00Z'));
    await page.goto('/');
    const dialog = await openForm(page);
    await installSubmit(page);
    await fillValidForm(dialog, 'Egendefinert');
    const toggle = dialog.getByRole('button', { name: 'Åpne datovelger' });
    const calendar = dialog.getByRole('dialog', { name: 'Velg dato' });

    await toggle.click();
    await expect(calendar).toBeVisible();
    await expect(calendar).toBeFocused();
    await expect(calendar).toHaveAttribute('id', /.+/);
    expect(await toggle.getAttribute('aria-controls')).toBe(await calendar.getAttribute('id'));
    await page.keyboard.press('Escape');
    await expect(calendar).toHaveCount(0);
    await expect(dialog).toBeVisible();
    await expect(toggle).toBeFocused();
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(toggle).not.toHaveAttribute('aria-controls');

    await toggle.click();
    await calendar.getByRole('button', { name: 'lørdag 31', exact: true }).click();
    await expect(calendar).toHaveCount(0);
    await expect(toggle).toBeFocused();
    await expect(dialog.getByLabel('Til og med')).toHaveValue('31.01.2026');
    await dialog.getByRole('button', { name: 'Be om tilgang' }).click();
    await expect(dialog.getByRole('status')).toContainText('Midlertidig tilgang er opprettet.');
    await expect
      .poll(() => page.evaluate(() => window.__testRequests[0]?.varighet))
      .toEqual({ type: 'egendefinert', tilDato: '2026-01-31' });
  });

  test('dialog og datovelger er i shadow DOM, uten horisontal overflow', async ({ page }) => {
    const dialog = await openForm(page);
    await dialog.getByRole('radio', { name: 'Egendefinert' }).check();
    await dialog.getByRole('button', { name: /åpne datovelger/i }).click();
    await expect(dialog.getByRole('grid')).toBeVisible();

    const layout = await page.evaluate(() => {
      const host = document.querySelector('midlertidig-tilgang-skjema');
      const shadow = host?.shadowRoot;
      const popup = shadow?.querySelector('dialog[open]');
      if (!(popup instanceof HTMLElement)) {
        throw new Error('Dialogen skal ligge i komponentens shadow DOM.');
      }
      const bounds = popup.getBoundingClientRect();
      const styles = getComputedStyle(popup);
      return {
        insideShadow: shadow?.contains(popup) ?? false,
        background: styles.backgroundColor,
        width: bounds.width,
        viewportWidth: window.innerWidth,
        documentWidth: document.documentElement.scrollWidth,
      };
    });
    expect(layout.insideShadow).toBe(true);
    expect(layout.background).not.toBe('rgba(0, 0, 0, 0)');
    expect(layout.width).toBeGreaterThan(0);
    expect(layout.width).toBeLessThanOrEqual(layout.viewportWidth);
    expect(layout.documentWidth).toBeLessThanOrEqual(layout.viewportWidth);
    const calendar = dialog.getByRole('dialog', { name: 'Velg dato' });
    const calendarBounds = await calendar.boundingBox();
    expect(calendarBounds).not.toBeNull();
    if (!calendarBounds) {
      throw new Error('Datovelgeren skal være synlig.');
    }
    expect(calendarBounds.x).toBeGreaterThanOrEqual(0);
    expect(calendarBounds.x + calendarBounds.width).toBeLessThanOrEqual(layout.viewportWidth);

    for (let index = 0; index < 12; index += 1) {
      await page.keyboard.press('Tab');
      const focusIsInside = await dialog.evaluate((element) => element.matches(':focus-within'));
      expect(focusIsInside).toBe(true);
    }
  });

  test('axe finner ingen WCAG 2.1 AA-avvik i skjema og datovelger', async ({ page }) => {
    const dialog = await openForm(page);
    const normalResults = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
    expect(normalResults.violations).toEqual([]);

    await dialog.getByRole('radio', { name: 'Egendefinert' }).check();
    await dialog.getByRole('button', { name: /åpne datovelger/i }).click();
    await expect(dialog.getByRole('grid')).toBeVisible();
    const dateResults = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
    expect(dateResults.violations).toEqual([]);
  });
});
