import React from 'react';
import { YcodeRenderer } from '@lololabs/ycode-react/renderer';
import type { YcodeBlockRenderProps, YcodeReactPlugin } from '@lololabs/ycode-react/plugin';
import type { Layer, Page } from '@lololabs/ycode-core';
import {
  configToBlocks,
  createInitialYcodeData,
  defineYcodeConfig,
  resolveConfigCategories,
  type YcodeCategoryConfig,
  type YcodeComponentConfig,
  type YcodeConfig,
  type YcodeData,
  type YcodeField,
  type YcodeFieldOption,
  type YcodeFieldType,
  type YcodeOverrides,
  type YcodeRootConfig,
} from './config';

export interface RenderProps<
   
  TConfig extends YcodeConfig<any> = YcodeConfig<any>,
> {
  config?: TConfig;
  data:
    | YcodeData
    | {
        layers?: Layer[];
        root?: { props?: Record<string, unknown>; title?: string };
        generatedCss?: string;
        pages?: Page[];
        folders?: Array<Record<string, unknown>>;
        pageLayers?: Record<string, Layer[]>;
      };
  /** Optional route slug (e.g. `'/'`, `'/about'`, `'/services/facial'`) when rendering from multi-page `YcodeData` */
  slug?: string;
  /** Optional HTTP error page code (`401`, `404`, `500`) when rendering a multi-page error page */
  errorCode?: 401 | 404 | 500;
  plugins?: YcodeReactPlugin[];
  blocks?: Record<string, React.ComponentType<YcodeBlockRenderProps>>;
  generatedCss?: string;
}

function normalizePath(path: string): string {
  const clean = path.trim().replace(/^\/+|\/+$/g, '');
  return clean ? `/${clean}` : '/';
}

function resolvePageSlugPath(
  page: Page,
  folders: Array<Record<string, unknown>>,
): string {
  const segments: string[] = [];
  let folderId = (page as { page_folder_id?: string | null }).page_folder_id ?? null;
  const visited = new Set<string>();

  while (folderId && !visited.has(folderId)) {
    visited.add(folderId);
    const folder = folders.find((f) => f.id === folderId);
    if (!folder) break;
    const folderSlug = typeof folder.slug === 'string' ? folder.slug.trim() : '';
    if (folderSlug) segments.unshift(folderSlug.replace(/^\/+|\/+$/g, ''));
    folderId = (folder.page_folder_id as string | null | undefined) ?? null;
  }

  const ownSlug = (page.slug ?? '').trim().replace(/^\/+|\/+$/g, '');
  if (!page.is_index && ownSlug) {
    segments.push(ownSlug);
  }
  return segments.length > 0 ? `/${segments.join('/')}` : '/';
}

function resolveLayersFromData(
  data: RenderProps['data'],
  slug?: string,
  errorCode?: 401 | 404 | 500,
): Layer[] {
  const pages = Array.isArray(data?.pages) ? data.pages : [];
  const pageLayers = data?.pageLayers ?? {};
  const folders = Array.isArray(data?.folders) ? data.folders : [];

  if (errorCode !== undefined && pages.length > 0) {
    const errPage = pages.find((p) => p.error_page === errorCode);
    if (errPage && Array.isArray(pageLayers[errPage.id])) {
      return pageLayers[errPage.id];
    }
  }

  if (slug !== undefined && pages.length > 0) {
    const target = normalizePath(slug);
    const matched = pages.find(
      (p) =>
        (p.error_page === null || p.error_page === undefined) &&
        resolvePageSlugPath(p, folders) === target,
    );
    if (matched && Array.isArray(pageLayers[matched.id])) {
      return pageLayers[matched.id];
    }
  }

  return Array.isArray(data?.layers) ? data.layers : [];
}

/**
 * React Server Component (RSC)-safe Ycode page renderer.
 * Mirrors Puck's `<Render config={config} data={data} />` API without `'use client'`.
 */
export function Render<
   
  TConfig extends YcodeConfig<any> = YcodeConfig<any>,
>({
  config,
  data,
  slug,
  errorCode,
  plugins,
  blocks,
  generatedCss,
}: RenderProps<TConfig>): React.ReactElement {
  const inlineBlocks = configToBlocks(config);
  const blockMap: Record<string, React.ComponentType<YcodeBlockRenderProps>> = {};

  for (const block of inlineBlocks) {
    if (block.render) {
      blockMap[block.type] = block.render;
    }
  }
  if (blocks) {
    Object.assign(blockMap, blocks);
  }

  const layers = resolveLayersFromData(data, slug, errorCode);
  const css = generatedCss ?? data?.generatedCss;

  const content = (
    <YcodeRenderer
      layers={layers}
      blocks={blockMap}
      plugins={plugins}
      generatedCss={css}
    />
  );

  if (config?.root?.render) {
    const rootProps = {
      ...(config.root.defaultProps ?? {}),
      ...(data?.root?.props ?? {}),
    };
    return <>{config.root.render({ ...rootProps, children: content })}</>;
  }

  return content;
}

export {
  configToBlocks,
  createInitialYcodeData,
  defineYcodeConfig,
  resolveConfigCategories,
  type YcodeCategoryConfig,
  type YcodeComponentConfig,
  type YcodeConfig,
  type YcodeData,
  type YcodeField,
  type YcodeFieldOption,
  type YcodeFieldType,
  type YcodeOverrides,
  type YcodeRootConfig,
};
