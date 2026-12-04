import { resolve } from 'node:path';
import { defineConfig } from 'tsup';

const cryptoShimPath = resolve(import.meta.dirname, 'src/shims/crypto.ts');

export default defineConfig([
  {
    entry: {
      index: 'src/index.ts',
    },
    tsconfig: resolve(import.meta.dirname, 'tsconfig.json'),
    format: ['esm', 'cjs'],
    dts: true,
    sourcemap: false,
    clean: false,
    platform: 'browser',
    target: 'es2022',
    banner: {
      js: "'use client';",
    },
    external: [
      'next',
      /^next\//,
      '@lololabs/ycode-core',
      '@lololabs/ycode-react',
      '@lololabs/ycode-react/plugin',
      'lucide-react',
      'zustand',
      /^zustand\//,
    ],
    noExternal: [
      /^(?!(?:next|@lololabs\/ycode-core|@lololabs\/ycode-react|lucide-react|zustand)(?:$|\/))/,
    ],
    loader: {
      '.svg': 'dataurl',
      '.png': 'dataurl',
      '.jpg': 'dataurl',
      '.webp': 'dataurl',
    },
    esbuildPlugins: [
      {
        name: 'ycode-studio-react-external-and-bridge',
        setup(build) {
          build.onResolve({ filter: /^(react|react-dom)(\/.*)?$/ }, (args) => {
            if (build.initialOptions.format === 'esm' && args.kind === 'require-call') {
              return { path: args.path, namespace: 'esm-cjs-bridge' };
            }
            return { path: args.path, external: true };
          });
          build.onLoad({ filter: /.*/, namespace: 'esm-cjs-bridge' }, (args) => ({
            contents: `import * as ns from '${args.path}'; export * from '${args.path}'; export default ns;`,
            loader: 'js',
          }));
        },
      },
      {
        name: 'ycode-studio-browser-shims',
        setup(build) {
          build.onResolve({ filter: /^(node:)?crypto$/ }, () => ({
            path: cryptoShimPath,
          }));
        },
      },
    ],
  },
  {
    entry: {
      render: 'src/render.tsx',
      config: 'src/config.ts',
    },
    tsconfig: resolve(import.meta.dirname, 'tsconfig.json'),
    format: ['esm', 'cjs'],
    dts: true,
    sourcemap: false,
    clean: false,
    platform: 'neutral',
    target: 'es2022',
    external: [
      'react',
      'react-dom',
      'react/jsx-runtime',
      'react/jsx-dev-runtime',
      '@lololabs/ycode-core',
      '@lololabs/ycode-react',
      '@lololabs/ycode-react/renderer',
      '@lololabs/ycode-react/plugin',
    ],
  },
]);
