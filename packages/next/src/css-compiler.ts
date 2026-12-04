import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { collectTailwindCandidates } from '@lololabs/ycode-core';
import type { Layer } from '@lololabs/ycode-core';

let baseInputPromise: Promise<{ css: string; base: string }> | null = null;

function isSafeCandidate(token: string): boolean {
  if (!token || token.length > 200) return false;
  if (/[<>{};]/.test(token)) return false;
  return true;
}

function resolveTailwindEntry(): string | null {
  const directCwd = join(process.cwd(), 'node_modules', 'tailwindcss', 'index.css');
  if (existsSync(directCwd)) {
    return directCwd;
  }
  const twCssSpecifier = ['tailwindcss', 'index.css'].join('/');
  try {
    const req = createRequire(import.meta.url);
    return req.resolve(twCssSpecifier);
  } catch {
    try {
      const cwdReq = createRequire(join(process.cwd(), 'package.json'));
      return cwdReq.resolve(twCssSpecifier);
    } catch {
      return null;
    }
  }
}

async function getBaseTailwindInput(): Promise<{ css: string; base: string } | null> {
  if (!baseInputPromise) {
    baseInputPromise = (async () => {
      const twPath = resolveTailwindEntry();
      if (!twPath) return { css: '', base: process.cwd() };
      const css = await readFile(twPath, 'utf-8');
      return { css, base: dirname(twPath) };
    })();
  }
  const resolved = await baseInputPromise;
  return resolved.css ? resolved : null;
}

/**
 * Compile minimal Tailwind v4 CSS for a Ycode layer tree.
 * Fresh compiler per call avoids Tailwind's incremental candidate leakage.
 */
export async function compilePageCss(layers: Layer[]): Promise<string> {
  const candidates = collectTailwindCandidates(layers).filter(isSafeCandidate);
  if (candidates.length === 0) return '';

  try {
    const twPkg = 'tailwindcss';
    const tw = await import(/* webpackIgnore: true */ twPkg);
    const baseInput = await getBaseTailwindInput();
    if (!baseInput || typeof tw.compile !== 'function') return '';

    const compiler = await tw.compile(baseInput.css, {
      base: baseInput.base,
      async loadStylesheet(id: string, base: string) {
        const fullPath = join(base, id);
        const content = await readFile(fullPath, 'utf-8');
        return { path: fullPath, content, base: dirname(fullPath) };
      },
    });

    return compiler.build(candidates);
  } catch {
    return '';
  }
}
