#!/usr/bin/env bun
/**
 * Copies the Supabase credentials the API needs into the two places a Worker
 * reads them from: `.dev.vars` for local `wrangler dev`, and the deployed
 * Worker's secret store.
 *
 * Values never touch argv or stdout. The upload is handed to `wrangler secret
 * bulk` on stdin, so a shell history or a process list cannot capture them.
 *
 * Run from the repo root:
 *   bun apps/api/scripts/sync-secrets.ts
 */
import { chmodSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const apiDir = join(import.meta.dir, '..');
const repoRoot = join(apiDir, '..', '..');

/** KEY=VALUE lines, surrounding quotes stripped. Empty values stay empty. */
function parseEnv(text: string): Record<string, string> {
  const values: Record<string, string> = {};
  for (const line of text.split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (!match) continue;
    const [, name, raw] = match;
    if (!name) continue;
    let value = raw ?? '';
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    values[name] = value;
  }
  return values;
}

function readEnv(path: string): Record<string, string> {
  return existsSync(path) ? parseEnv(readFileSync(path, 'utf8')) : {};
}

const apiEnv = {
  ...readEnv(join(repoRoot, '.env')),
  ...readEnv(join(apiDir, '.env.local')),
};
const webEnv = readEnv(join(repoRoot, 'apps', 'web', '.env.local'));
const devVarsPath = join(apiDir, '.dev.vars');

const supabaseUrl = (
  process.env.SUPABASE_URL ||
  apiEnv.SUPABASE_URL ||
  webEnv.VITE_SUPABASE_URL ||
  ''
)
  .trim()
  .replace(/\/rest\/v1\/?$/, '')
  .replace(/\/+$/, '');
const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || apiEnv.SUPABASE_SERVICE_ROLE_KEY || '').trim();

if (!supabaseUrl || !serviceRoleKey) {
  console.error('Missing SUPABASE_URL (or VITE_SUPABASE_URL) / SUPABASE_SERVICE_ROLE_KEY in the local env files.');
  process.exit(1);
}

// Existing local settings win over the API's env file; the two values this
// script exists for are then set explicitly.
const merged = { ...apiEnv, ...readEnv(devVarsPath) };
merged.SUPABASE_URL = supabaseUrl;
merged.SUPABASE_SERVICE_ROLE_KEY = serviceRoleKey;

const body = Object.entries(merged)
  .map(([name, value]) => (/[\s#"']/.test(value) ? `${name}=${JSON.stringify(value)}` : `${name}=${value}`))
  .join('\n');
writeFileSync(devVarsPath, `${body}\n`, { mode: 0o600 });
chmodSync(devVarsPath, 0o600);

console.log(`wrote ${Object.keys(merged).length} variables to apps/api/.dev.vars`);

const child = Bun.spawn(['bunx', 'wrangler', 'secret', 'bulk'], {
  cwd: apiDir,
  stdin: new TextEncoder().encode(
    JSON.stringify({ SUPABASE_URL: supabaseUrl, SUPABASE_SERVICE_ROLE_KEY: serviceRoleKey }),
  ),
  stdout: 'inherit',
  stderr: 'inherit',
});

const code = await child.exited;
if (code !== 0) process.exit(code);

console.log('uploaded SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY to the Worker');
