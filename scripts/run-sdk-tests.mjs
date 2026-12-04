import console from 'node:console';
import process from 'node:process';
import { mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const esbuild = require('esbuild');

const rootDir = resolve(import.meta.dirname, '..');
const packagesDir = join(rootDir, 'packages');

function collectTests(dir, results = []) {
  for (const entry of readdirSync(dir)) {
    if (entry === 'node_modules' || entry === 'dist') continue;
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) {
      collectTests(full, results);
    } else if (/\.test\.(ts|tsx)$/.test(entry)) {
      results.push(full);
    }
  }
  return results;
}

const testFiles = collectTests(packagesDir);

if (testFiles.length === 0) {
  console.log('No SDK test files found.');
  process.exit(0);
}

const tempOutDir = join(rootDir, '.sdk-test-tmp');
rmSync(tempOutDir, { recursive: true, force: true });
mkdirSync(tempOutDir, { recursive: true });

try {
  const compiledFiles = [];
  for (let i = 0; i < testFiles.length; i++) {
    const src = testFiles[i];
    const outfile = join(tempOutDir, `${i}_${basename(src).replace(/\.tsx?$/, '.cjs')}`);
    await esbuild.build({
      entryPoints: [src],
      outfile,
      bundle: true,
      platform: 'node',
      format: 'cjs',
      target: 'node20',
      sourcemap: 'inline',
      packages: 'external',
      alias: {
        '@lololabs/ycode-core': join(rootDir, 'packages/core/src/index.ts'),
        '@lololabs/ycode-core/server': join(rootDir, 'packages/core/src/server/index.ts'),
        '@lololabs/ycode-core/client': join(rootDir, 'packages/core/src/client/index.ts'),
        '@lololabs/ycode-react': join(rootDir, 'packages/react/src/index.ts'),
        '@lololabs/ycode-react/renderer': join(rootDir, 'packages/react/src/renderer/index.ts'),
        '@lololabs/ycode-plugin-ai': join(rootDir, 'packages/plugin-ai/src/index.ts'),
        '@lololabs/ycode-plugin-ai/server': join(rootDir, 'packages/plugin-ai/src/server/index.ts'),
        '@lololabs/ycode-plugin-ai/client': join(rootDir, 'packages/plugin-ai/src/client/index.ts'),
        '@lololabs/ycode-next': join(rootDir, 'packages/next/src/index.ts'),
        '@lololabs/ycode-next/client': join(rootDir, 'packages/next/src/client.ts'),
      },
    });
    compiledFiles.push(outfile);
  }

  console.log(`Running ${testFiles.length} SDK test file(s):`);
  for (const file of testFiles) {
    console.log(` - ${file}`);
  }

  const result = spawnSync(process.execPath, ['--test', ...compiledFiles], {
    cwd: rootDir,
    stdio: 'inherit',
  });

  process.exitCode = result.status ?? 1;
} finally {
  rmSync(tempOutDir, { recursive: true, force: true });
}
