import AxeBuilder from '@axe-core/playwright';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';

type PackageRequest = {
  brukerId: string;
  begrunnelse: string;
  varighet: { type: 'ut-dagen' };
};

declare global {
  interface Window {
    __packageReady: boolean;
    __packageRequest?: PackageRequest;
    __packageCreated: number;
    __packageClosed: number;
    __packageEventHasDetail?: boolean;
    __packageSuccessActionStates: boolean[];
  }
}

test('nettleserfilen registrerer skjemaet når den lastes som modul fra en annen origin', async ({ page }) => {
  const consumer = process.env.PACKAGE_TEST_CONSUMER;
  if (!consumer) {
    throw new Error('Pakkekonsumenten er ikke klargjort.');
  }
  const packageSource = await readFile(
    join(consumer, 'node_modules/@navikt/midlertidig-tilgang-skjema/dist/index.js'),
    'utf8',
  );
  const moduleUrl = 'https://cdn.example.test/prod/0.0.0/midlertidig-tilgang-skjema.wc.js';
  await page.route(moduleUrl, (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      headers: { 'Access-Control-Allow-Origin': '*' },
      body: packageSource,
    }),
  );
  await page.route('**/cdn-harness.html', (route) =>
    route.fulfill({
      contentType: 'text/html',
      headers: { 'Content-Security-Policy': "default-src 'self'; script-src https://cdn.example.test" },
      body: `<script type="module" src="${moduleUrl}"></script>`,
    }),
  );

  await page.goto('/cdn-harness.html');
  await expect.poll(() => page.evaluate(() => !!customElements.get('midlertidig-tilgang-skjema'))).toBe(true);
});

test('installert tarball fungerer alene under CSP uten eksterne forespørsler', async ({ page, baseURL }) => {
  const consumer = process.env.PACKAGE_TEST_CONSUMER;
  if (!consumer) {
    throw new Error('Pakkekonsumenten er ikke klargjort.');
  }
  const installed = join(consumer, 'node_modules/@navikt/midlertidig-tilgang-skjema');
  const manifest = JSON.parse(await readFile(join(installed, 'package.json'), 'utf8'));
  expect(Object.keys(manifest.dependencies ?? {})).toEqual([]);
  expect(Object.keys(manifest.peerDependencies ?? {})).toEqual([]);
  const packageSource = await readFile(join(installed, 'dist/index.js'), 'utf8');
  const harness = await readFile(join(consumer, 'compiled/consumer.js'), 'utf8');
  expect(packageSource).not.toMatch(/\bprocess\.env\b/);
  expect(packageSource).not.toContain('Demo: enkelttilgang');
  expect(packageSource).not.toContain('Simulert svar');

  const externalRequests: string[] = [];
  const runtimeErrors: string[] = [];
  const cspErrors: string[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).origin !== baseURL) {
      externalRequests.push(request.url());
    }
  });
  page.on('pageerror', (error) => runtimeErrors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') {
      cspErrors.push(message.text());
    }
  });

  await page.route('**/package-harness.html', async (route) => {
    await route.fulfill({
      contentType: 'text/html',
      headers: {
        'Content-Security-Policy':
          "default-src 'self'; script-src 'self'; style-src 'self'; font-src 'self'; connect-src 'self'; img-src 'self'",
      },
      body: `<!doctype html>
        <html lang="nb">
          <head><meta charset="utf-8"><title>Bibliotektest</title></head>
          <body>
            <button type="button" id="open">Åpne</button>
            <script type="module" src="/package-harness.js"></script>
          </body>
        </html>`,
    });
  });
  await page.route('**/dist/index.js', async (route) => {
    await route.fulfill({
      contentType: 'text/javascript',
      body: packageSource,
    });
  });
  await page.route('**/package-harness.js', async (route) => {
    await route.fulfill({
      contentType: 'text/javascript',
      body: harness.replaceAll('@navikt/midlertidig-tilgang-skjema', '/dist/index.js'),
    });
  });

  await page.goto(`${baseURL}/package-harness.html`);
  await expect.poll(() => page.evaluate(() => window.__packageReady)).toBe(true);
  await page.getByRole('button', { name: 'Åpne' }).click();
  const dialog = page.getByRole('dialog', { name: 'Enkelttilgang' });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel('Hvorfor trenger du tilgang til brukeren?').fill('Testbegrunnelse for pakketilgang.');
  await dialog.getByRole('radio', { name: 'Ut dagen' }).check();
  const accessibility = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  expect(accessibility.violations).toEqual([]);

  await dialog.getByRole('button', { name: 'Be om tilgang' }).click();
  await expect(dialog.getByRole('status')).toContainText(
    'Midlertidig tilgang er opprettet. Du kan nå prøve å åpne brukeren igjen.',
  );
  expect(await page.evaluate(() => window.__packageRequest)).toEqual({
    brukerId: '00000000000',
    begrunnelse: 'Testbegrunnelse for pakketilgang.',
    varighet: { type: 'ut-dagen' },
  });
  expect(await page.evaluate(() => window.__packageCreated)).toBe(1);
  expect(await page.evaluate(() => window.__packageEventHasDetail)).toBe(false);
  expect(await page.evaluate(() => window.__packageSuccessActionStates)).toEqual([]);
  await expect(dialog).toBeVisible();
  const successAccessibility = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  expect(successAccessibility.violations).toEqual([]);
  await dialog.getByRole('button', { name: 'Lukk og last siden på nytt', exact: true }).focus();
  await page.keyboard.press('Enter');
  await expect(dialog).toHaveCount(0);
  expect(await page.evaluate(() => window.__packageClosed)).toBe(1);
  expect(await page.evaluate(() => window.__packageSuccessActionStates)).toEqual([false]);
  expect(externalRequests).toEqual([]);
  expect(runtimeErrors).toEqual([]);
  expect(cspErrors).toEqual([]);
});
