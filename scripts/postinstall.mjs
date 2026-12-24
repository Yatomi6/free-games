// Some npm versions skip dependency install scripts. Make sure the Electron
// binary is present after `npm install`.
import { existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const electronDir = path.join(root, 'node_modules', 'electron');
const electronBin = path.join(electronDir, 'dist', 'electron');
const installScript = path.join(electronDir, 'install.js');

if (!existsSync(electronBin) && existsSync(installScript)) {
  console.log('Electron binary missing, downloading it…');
  execFileSync(process.execPath, [installScript], { cwd: root, stdio: 'inherit' });
}
