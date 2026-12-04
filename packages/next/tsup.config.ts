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
    external: ['next', 'next/navigation', 'react', 'react-dom', 'tailwindcss', '@ycode/core', '@ycode/react', '@ycode/react/renderer'],
  },
  {
    entry: {
      client: 'src/client.ts',
    },
    format: ['esm', 'cjs'],
    dts: true,
    sourcemap: true,
    clean: false,
    external: ['next', 'next/navigation', 'react', 'react-dom', '@ycode/core', '@ycode/react'],
    banner: {
      js: "'use client';",
    },
  },
]);
