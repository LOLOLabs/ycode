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
      '@lololabs/ycode-core',
      '@lololabs/ycode-core/server',
      '@lololabs/ycode-core/client',
      '@lololabs/ycode-react',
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
    external: ['react', 'react-dom', 'lucide-react', '@lololabs/ycode-core', '@lololabs/ycode-react'],
    banner: {
      js: "'use client';",
    },
  },
]);
