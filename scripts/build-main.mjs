// Builds the Electron main process and preload script with esbuild.
import { build } from 'esbuild';
import { copyFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outdir = path.join(root, 'dist-electron');

export const mainBuildOptions = {
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node22',
  external: ['electron'],
  sourcemap: false,
  logLevel: 'warning',
  absWorkingDir: root,
};

export async function buildMain() {
  await mkdir(outdir, { recursive: true });
  await Promise.all([
    build({
      ...mainBuildOptions,
      entryPoints: ['src/main/main.ts'],
      outfile: 'dist-electron/main.cjs',
    }),
    build({
      ...mainBuildOptions,
      entryPoints: ['src/main/preload.ts'],
      outfile: 'dist-electron/preload.cjs',
    }),
  ]);
  await copyFile(path.join(root, 'build/icon.png'), path.join(outdir, 'icon.png'));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await buildMain();
  console.log('Main process built → dist-electron/');
}
