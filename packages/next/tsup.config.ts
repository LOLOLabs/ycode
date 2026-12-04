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
    external: ['next', 'next/navigation', 'react', 'react-dom', 'tailwindcss', '@lololabs/ycode-core', '@lololabs/ycode-react', '@lololabs/ycode-react/renderer'],
  },
  {
    entry: {
      client: 'src/client.ts',
    },
    format: ['esm', 'cjs'],
    dts: true,
    sourcemap: true,
    clean: false,
    external: ['next', 'next/navigation', 'react', 'react-dom', '@lololabs/ycode-core', '@lololabs/ycode-react'],
    banner: {
      js: "'use client';",
    },
  },
]);
