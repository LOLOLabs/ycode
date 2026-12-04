import React from 'react';
import type { Layer, Page, PageLayers, YcodeRequestContext, YcodeServerInstance } from '@lololabs/ycode-core';
import { YcodeRenderer } from '@lololabs/ycode-react/renderer';
import type { YcodeBlockRenderProps, YcodeReactPlugin } from '@lololabs/ycode-react';
import { compilePageCss } from './css-compiler';

export function normalizeSlugParam(slug?: string[] | string): string {
  if (!slug || (Array.isArray(slug) && slug.length === 0)) return '/';
  const raw = Array.isArray(slug) ? slug.join('/') : slug;
  if (!raw || raw === '/') return '/';
  return raw.startsWith('/') ? raw : `/${raw}`;
}

export interface LoadedYcodePage {
  page: Page;
  pageLayers: PageLayers;
  layers: Layer[];
  generatedCss: string;
}

export async function loadYcodePage(
  server: YcodeServerInstance,
  slug?: string[] | string,
  options?: { allowDraft?: boolean; context?: YcodeRequestContext },
): Promise<LoadedYcodePage | null> {
  const normalizedSlug = normalizeSlugParam(slug);
  const ctx = options?.context;
  const page = await server.dataAdapter.getPageBySlug(normalizedSlug, ctx);
  if (!page || (!page.is_published && !options?.allowDraft)) {
    return null;
  }

  let pageLayers = await server.dataAdapter.getPageLayers(page.id, { published: true }, ctx);
  if (!pageLayers && options?.allowDraft) {
    pageLayers = await server.dataAdapter.getPageLayers(page.id, { published: false }, ctx);
  }
  if (!pageLayers) return null;

  const layers = pageLayers.layers ?? [];
  let generatedCss = pageLayers.generated_css ?? '';
  if (!generatedCss && layers.length > 0) {
    generatedCss = server.compileCss
      ? await server.compileCss(layers)
      : await compilePageCss(layers);
  }

  return { page, pageLayers, layers, generatedCss };
}

export async function getYcodePageMetadata(
  server: YcodeServerInstance,
  slug?: string[] | string,
  options?: { allowDraft?: boolean; context?: YcodeRequestContext },
): Promise<{ title?: string; description?: string }> {
  const loaded = await loadYcodePage(server, slug, options);
  if (!loaded) return {};
  return {
    title: loaded.page.settings?.seo?.title || loaded.page.name,
    description: loaded.page.settings?.seo?.description,
  };
}

export interface YcodeNextPageProps {
  server: YcodeServerInstance;
  slug?: string[] | string;
  plugins?: YcodeReactPlugin[];
  blocks?: Record<string, React.ComponentType<YcodeBlockRenderProps>>;
  allowDraft?: boolean;
  context?: YcodeRequestContext;
  fallback?: React.ReactNode;
}

/**
 * Drop-in Next.js Server Component for rendering published Ycode pages.
 */
export async function YcodeNextPage({
  server,
  slug,
  plugins,
  blocks,
  allowDraft = false,
  context,
  fallback = null,
}: YcodeNextPageProps) {
  const loaded = await loadYcodePage(server, slug, { allowDraft, context });
  if (!loaded) {
    return <>{fallback}</>;
  }

  return (
    <YcodeRenderer
      layers={loaded.layers}
      plugins={plugins}
      blocks={blocks}
      generatedCss={loaded.generatedCss}
    />
  );
}
