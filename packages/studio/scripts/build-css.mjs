import { Buffer } from 'node:buffer';
import console from 'node:console';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import process from 'node:process';

const packageDir = resolve(import.meta.dirname, '..');
const rootDir = resolve(packageDir, '..', '..');
const distDir = join(packageDir, 'dist');
const outCssPath = join(distDir, 'styles.css');
const rootPkgJson = join(rootDir, 'package.json');
const rootReq = createRequire(rootPkgJson);

const WRAPPER_CANDIDATES = [
  'dark',
  'h-full',
  'w-full',
  'h-screen',
  'w-screen',
  'overflow-hidden',
  'bg-background',
  'text-foreground',
  'font-sans',
  'antialiased',
  'text-xs',
];

function resolveStylesheet(id, base, twDir) {
  const rel = join(base, id);
  if (existsSync(rel)) return rel;
  if (id === 'tw-animate-css') {
    const animatePath = join(rootDir, 'node_modules', 'tw-animate-css', 'dist', 'tw-animate.css');
    if (existsSync(animatePath)) return animatePath;
  }
  if (id.startsWith('tailwindcss/')) {
    const twFile = join(twDir, id.slice('tailwindcss/'.length));
    if (existsSync(twFile)) return twFile;
  }
  try {
    return rootReq.resolve(id);
  } catch {
    throw new Error(`Unable to resolve stylesheet "${id}" from "${base}"`);
  }
}

async function build() {
  const { Scanner } = rootReq('@tailwindcss/oxide');
  const { compile } = await import('tailwindcss');
  const twDir = dirname(rootReq.resolve('tailwindcss/index.css'));

  const globalsCss = readFileSync(join(rootDir, 'app', 'globals.css'), 'utf-8');
  const preflightRaw = readFileSync(join(twDir, 'preflight.css'), 'utf-8').replace(
    /^html,\s*\r?\n:host\s*\{/m,
    '& {',
  );

  const themeMatch = globalsCss.match(/@theme inline\s*\{([\s\S]*?)\n\}/);
  const rootVarsMatch = globalsCss.match(/:root\s*\{([\s\S]*?)\n\}/);
  const darkVarsMatch = globalsCss.match(/\.dark\s*\{([\s\S]*?)\n\}/);
  const animationsMatch = globalsCss.match(/(@keyframes shimmer[\s\S]*?)(?=:root\s*\{)/);
  const tailCustomMatch = globalsCss.match(/(\/\* Icon SVG styling[\s\S]*)$/);

  const themeInlineBody = themeMatch ? themeMatch[1] : '';
  const colorVarMappings = themeInlineBody
    .split(/\r?\n/)
    .filter((line) => /^\s*--color-/.test(line))
    .join('\n');

  const studioInputCss = `
@layer theme, base, components, utilities;
@import "tailwindcss/theme.css" layer(theme);
@import "tailwindcss/utilities.css" layer(utilities);
@import "tw-animate-css";

@custom-variant dark (&:is(.dark *));
@custom-variant current (&[aria-current]);
@custom-variant disabled (&:is(:disabled, [aria-disabled]));

@theme inline {
${themeInlineBody}
}

${animationsMatch ? animationsMatch[1] : ''}

:is(
  html.ycode-studio-active.dark,
  html.ycode-studio-active .ycode-studio-root.dark,
  .ycode-studio-root.dark,
  html.ycode-studio-active.dark [data-radix-popper-content-wrapper],
  html.ycode-studio-active.dark [role="dialog"],
  html.ycode-studio-active.dark [role="menu"],
  html.ycode-studio-active.dark [role="listbox"],
  html.ycode-studio-active.dark [data-sonner-toaster]
) {
${darkVarsMatch ? darkVarsMatch[1] : ''}
${colorVarMappings}
  --font-sans: var(--font-inter, 'Inter', ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif);
  color-scheme: dark;
}

:is(
  html.ycode-studio-active.ycode-studio-light,
  html.ycode-studio-active .ycode-studio-root.ycode-studio-light,
  .ycode-studio-root.ycode-studio-light,
  html.ycode-studio-active.ycode-studio-light [data-radix-popper-content-wrapper],
  html.ycode-studio-active.ycode-studio-light [role="dialog"],
  html.ycode-studio-active.ycode-studio-light [role="menu"],
  html.ycode-studio-active.ycode-studio-light [role="listbox"],
  html.ycode-studio-active.ycode-studio-light [data-sonner-toaster]
) {
${rootVarsMatch ? rootVarsMatch[1] : ''}
${colorVarMappings}
  --font-sans: var(--font-inter, 'Inter', ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif);
  color-scheme: light;
}

@layer base {
  :where(
    .ycode-studio-root,
    html.ycode-studio-active [data-radix-popper-content-wrapper],
    html.ycode-studio-active [role="dialog"],
    html.ycode-studio-active [role="menu"],
    html.ycode-studio-active [role="listbox"],
    html.ycode-studio-active [data-sonner-toaster]
  ) {
${preflightRaw}
    *, ::after, ::before {
      border-color: var(--border);
      outline-color: color-mix(in oklab, var(--ring) 50%, transparent);
    }
    iframe:focus {
      outline: none;
    }
  }

  html.ycode-studio-active,
  html.ycode-studio-active body {
    background-color: var(--background);
    color: var(--foreground);
  }

  .ycode-studio-root,
  html.ycode-studio-active [data-radix-popper-content-wrapper],
  html.ycode-studio-active [role="dialog"],
  html.ycode-studio-active [role="menu"],
  html.ycode-studio-active [role="listbox"],
  html.ycode-studio-active [data-sonner-toaster] {
    font-family: var(--font-sans);
    font-size: 0.75rem;
    line-height: 1rem;
    color: var(--foreground);
    -webkit-font-smoothing: antialiased;
    -moz-osx-font-smoothing: grayscale;
  }
}

@layer utilities {
  .no-scrollbar::-webkit-scrollbar { display: none; }
  .no-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }

  .bg-checkerboard {
    background-image: repeating-linear-gradient(45deg, #ccc 25%, transparent 25%, transparent 75%, #ccc 75%, #ccc), repeating-linear-gradient(45deg, #ccc 25%, transparent 25%, transparent 75%, #ccc 75%, #ccc);
    background-position: 0 0, 4px 4px;
    background-size: 8px 8px;
  }
}

${tailCustomMatch ? tailCustomMatch[1] : ''}
`;

  const scanner = new Scanner({
    sources: [
      { base: rootDir, pattern: 'app/(builder)/ycode/components/**/*.{ts,tsx,js,jsx}', negated: false },
      { base: rootDir, pattern: 'components/**/*.{ts,tsx,js,jsx}', negated: false },
      { base: rootDir, pattern: 'hooks/**/*.{ts,tsx,js,jsx}', negated: false },
      { base: rootDir, pattern: 'stores/**/*.{ts,tsx,js,jsx}', negated: false },
      { base: rootDir, pattern: 'lib/**/*.{ts,tsx,js,jsx}', negated: false },
      { base: rootDir, pattern: 'lib/mcp/**/*', negated: true },
      { base: rootDir, pattern: 'lib/agent/**/*', negated: true },
      { base: rootDir, pattern: 'packages/studio/src/**/*.{ts,tsx,js,jsx}', negated: false },
      { base: rootDir, pattern: 'packages/plugin-ai/src/**/*.{ts,tsx,js,jsx}', negated: false },
    ],
  });

  const candidateSet = new Set(scanner.scan());
  for (const token of WRAPPER_CANDIDATES) {
    candidateSet.add(token);
  }
  const candidates = Array.from(candidateSet);

  const compiler = await compile(studioInputCss, {
    base: twDir,
    async loadStylesheet(id, base) {
      const fullPath = resolveStylesheet(id, base, twDir);
      return {
        path: fullPath,
        content: readFileSync(fullPath, 'utf-8'),
        base: dirname(fullPath),
      };
    },
  });

  const compiled = compiler.build(candidates);
  mkdirSync(distDir, { recursive: true });
  writeFileSync(outCssPath, compiled, 'utf-8');
  console.log(
    `Built @lololabs/ycode-studio CSS (${candidates.length} candidates, ${(Buffer.byteLength(compiled) / 1024).toFixed(1)} KB) -> ${outCssPath}`,
  );
}

build().catch((err) => {
  console.error(err);
  process.exit(1);
});
