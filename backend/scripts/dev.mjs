// Runs setup and starts the backend API (plus the local dev database when MONGODB_URI points to port 27018).
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import './setup.mjs';

const backendRoot = fileURLToPath(new URL('..', import.meta.url));
const atBackend = (p) => fileURLToPath(new URL(`../${p}`, import.meta.url));
const envText = readFileSync(atBackend('.env'), 'utf8');
const uriMatch = envText.match(/^MONGODB_URI=(.*)$/m);
const mongoUri = (process.env.MONGODB_URI ?? uriMatch?.[1] ?? '').trim();
const usesLocalDevDb = /^mongodb:\/\/(127\.0\.0\.1|localhost):27018(\/|$|\?)/.test(mongoUri);

const tsxCli = atBackend('node_modules/tsx/dist/cli.mjs');
const concCli = atBackend('node_modules/concurrently/dist/bin/index.js');

const args = usesLocalDevDb
  ? [concCli, '-k', '-n', 'db,api', '-c', 'gray,blue', 'node scripts/dev-db.mjs', `node "${tsxCli}" watch --clear-screen=false src/server.ts`]
  : [tsxCli, 'watch', '--clear-screen=false', 'src/server.ts'];

const child = spawn(process.execPath, args, { cwd: backendRoot, stdio: 'inherit' });

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => child.kill(signal));
}
child.on('exit', (code) => process.exit(code ?? 0));
