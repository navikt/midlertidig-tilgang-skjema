import { execFileSync } from 'node:child_process';
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export default async function setup() {
  const root = fileURLToPath(new URL('../../', import.meta.url));
  const artifacts = join(root, 'artifacts');
  await mkdir(artifacts, { recursive: true });
  execFileSync('npm', ['pack', '--ignore-scripts=false', '--foreground-scripts', '--pack-destination', artifacts], {
    cwd: root,
    stdio: 'inherit',
  });
  const { version } = JSON.parse(await readFile(join(root, 'package.json'), 'utf8')) as { version: string };
  const tarball = join(artifacts, `navikt-midlertidig-tilgang-skjema-${version}.tgz`);
  const consumer = await mkdtemp(join(tmpdir(), 'midlertidig-tilgang-consumer-'));
  try {
    await writeFile(join(consumer, 'package.json'), JSON.stringify({ private: true, type: 'module' }));
    for (const file of ['consumer.ts', 'tsconfig.json']) {
      await copyFile(join(root, 'tests/package', file), join(consumer, file));
    }
    execFileSync(
      'npm',
      ['install', '--offline', '--ignore-scripts', '--no-audit', '--no-fund', '--package-lock=false', tarball],
      { cwd: consumer, stdio: 'inherit' },
    );
    execFileSync(process.execPath, [join(root, 'node_modules/typescript/bin/tsc'), '-p', consumer], {
      cwd: consumer,
      stdio: 'inherit',
    });
    process.env.PACKAGE_TEST_CONSUMER = consumer;
  } catch (error) {
    await rm(consumer, { recursive: true, force: true });
    throw error;
  }
  return async () => {
    await rm(consumer, { recursive: true, force: true });
  };
}
