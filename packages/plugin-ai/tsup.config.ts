import { defineConfig } from 'tsup';

export default defineConfig([
  {
    entry: {
      index: 'src/index.ts',
      server: 'src/server/index.ts',
    },
    format: ['esm', 'cjs'],
    dts: true,
    sourcemap: true,
    clean: false,
    external: [
      'react',
      'react-dom',
      'lucide-react',
      '@ycode/core',
      '@ycode/core/server',
      '@ycode/core/client',
      '@ycode/react',
      '@anthropic-ai/sdk',
      'openai',
      '@google/genai',
    ],
  },
  {
    entry: {
      client: 'src/client/index.ts',
    },
    format: ['esm', 'cjs'],
    dts: true,
    sourcemap: true,
    clean: false,
    external: ['react', 'react-dom', 'lucide-react', '@ycode/core', '@ycode/react'],
    banner: {
      js: "'use client';",
    },
  },
]);
