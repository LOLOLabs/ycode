import { copyFileSync } from 'node:fs';
import { join } from 'node:path';
import { defineConfig } from 'tsup';

export default defineConfig([
  {
    entry: {
      index: 'src/index.ts',
    },
    format: ['esm', 'cjs'],
    dts: true,
    sourcemap: true,
    clean: false,
    external: ['react', 'react-dom', 'react-dom/client', '@lololabs/ycode-core'],
    banner: {
      js: "'use client';",
    },
    async onSuccess() {
      copyFileSync(
        join(import.meta.dirname, 'src/styles/builder.css'),
        join(import.meta.dirname, 'dist/styles.css'),
      );
    },
  },
  {
    entry: {
      renderer: 'src/renderer/index.ts',
      plugin: 'src/plugins/index.ts',
    },
    format: ['esm', 'cjs'],
    dts: true,
    sourcemap: true,
    clean: false,
    external: ['react', 'react-dom', '@lololabs/ycode-core'],
  },
]);
