// Starts the Vite dev server, builds the Electron entry points and launches Electron.
import { createServer } from 'vite';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import electronPath from 'electron';
import { buildMain } from './build-main.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

await buildMain();

const server = await createServer({ configFile: path.join(root, 'vite.config.mts') });
await server.listen();

const url = server.resolvedUrls?.local?.[0] ?? 'http://127.0.0.1:5173/';
console.log(`Vite dev server: ${url}`);

const child = spawn(electronPath, ['.'], {
  cwd: root,
  stdio: 'inherit',
  env: { ...process.env, VITE_DEV_SERVER_URL: url },
});

let closing = false;
async function shutdown(code = 0) {
  if (closing) return;
  closing = true;
  if (!child.killed) child.kill();
  await server.close().catch(() => {});
  process.exit(code);
}

child.on('exit', (code) => shutdown(code ?? 0));
process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));
