import { readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const value = process.env.POSNEX_API_BASE_URL?.trim();
if (!value) throw new Error('Configura POSNEX_API_BASE_URL con la URL HTTPS de la API, incluyendo /api/v1.');

const api = new URL(value);
if (api.protocol !== 'https:' || api.username || api.password || api.search || api.hash
    || !['/api/v1', '/api/v1/'].includes(api.pathname)) {
  throw new Error('POSNEX_API_BASE_URL debe tener el formato https://<api>/api/v1.');
}

const index = 'src/index.html';
const original = readFileSync(index, 'utf8');
const meta = '<meta name="posnex-api-base" content="">';
if (!original.includes(meta)) throw new Error('Falta el campo posnex-api-base en src/index.html.');

try {
  writeFileSync(index, original.replace(meta, '<meta name="posnex-api-base" content="' + api.origin + '/api/v1">'));
  const result = spawnSync(process.execPath, ['node_modules/@angular/cli/bin/ng.js', 'build', '--configuration', 'production'], {
    stdio: 'inherit'
  });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
} finally {
  writeFileSync(index, original);
}
