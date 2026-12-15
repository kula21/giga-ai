/**
 * Dnevna sinhronizacija kataloga sa javne stranice giga.ba.
 *
 * Pokrece ga Windows Task Scheduler (vidi scripts/register-daily-task.cmd),
 * a moze i rucno:  npm run daily
 *
 * Sve se pise u backups/daily-sync.log, tako da se vidi sta je uradjeno i kad.
 */
const { spawnSync } = require('node:child_process');
const { appendFileSync, mkdirSync } = require('node:fs');
const { join } = require('node:path');

const ROOT = process.cwd();
const LOG = join(ROOT, 'backups', 'daily-sync.log');

mkdirSync(join(ROOT, 'backups'), { recursive: true });

function log(line) {
  const stamped = `[${new Date().toISOString()}] ${line}`;
  console.log(stamped);
  appendFileSync(LOG, stamped + '\n', 'utf8');
}

function run(title, command, args) {
  log(`--- ${title} ---`);
  const result = spawnSync(command, args, {
    cwd: ROOT,
    stdio: 'inherit',
    shell: true,
    env: { ...process.env, NODE_OPTIONS: process.env.NODE_OPTIONS ?? '--max-old-space-size=4096' },
  });
  log(`--- ${title}: izlazni kod ${result.status ?? 'nepoznat'} ---`);
  return result.status === 0;
}

const quick = process.argv.includes('--quick');

(async () => {
  log(`========== Dnevna sinhronizacija: pocetak${quick ? ' (brza proba)' : ''} ==========`);

  const ok = run('giga.ba katalog', 'npx', [
    'tsx',
    '--env-file=.env.local',
    'worker/cli.ts',
    `--mode=${quick ? 'sync' : 'full'}`,
  ]);

  log(`========== Dnevna sinhronizacija: ${ok ? 'uspjesno' : 'sa greskama'} ==========`);
  process.exit(ok ? 0 : 1);
})().catch((error) => {
  log(`Neuspjeh: ${String(error)}`);
  process.exit(1);
});
