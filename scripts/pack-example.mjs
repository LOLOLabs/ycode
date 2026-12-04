import console from 'node:console';
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import process from 'node:process';

const rootDir = resolve(import.meta.dirname, '..');
const destDir = join(rootDir, 'examples', 'next-host', '.ycode-local');
const packages = ['core', 'react', 'plugin-ai', 'next', 'studio'];

mkdirSync(destDir, { recursive: true });

for (const pkg of packages) {
  const pkgDir = join(rootDir, 'packages', pkg);
  console.log(`Packing @lololabs/ycode-${pkg} -> ${destDir}`);
  const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const res = spawnSync(npmCmd, ['pack', '--pack-destination', destDir], {
    cwd: pkgDir,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
  if (res.status !== 0) {
    process.exit(res.status ?? 1);
  }
}
