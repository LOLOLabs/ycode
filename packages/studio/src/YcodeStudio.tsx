'use client';

import React, { Suspense, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import type { InlineBlockConfig, YcodeReactPlugin } from '@lololabs/ycode-react/plugin';
import YCodeBuilder from '@/app/(builder)/ycode/components/YCodeBuilderMain';
import {
  acquireYcodeSdkSession,
  configureYcodeSdk,
  createStudioPluginApi,
  ensureYcodeFetchInterceptor,
  initLocalDocumentState,
  releaseYcodeSdkSession,
  type YcodeRuntimeData,
  type YcodeSdkMode,
} from '@/lib/sdk-runtime';
import { createBlockLayer } from '@lololabs/ycode-core';
import { usePagesStore } from '@/stores/usePagesStore';
import { useEditorStore } from '@/stores/useEditorStore';
import type { Layer } from '@/types';
import {
  configToBlocks,
  resolveConfigCategories,
  type YcodeConfig,
  type YcodeData,
  type YcodeOverrides,
} from './config';

export interface YcodeStudioProps<
   
  TConfig extends YcodeConfig<any> = YcodeConfig<any>,
> {
  /** Puck-style component/category/root configuration */
  config?: TConfig;
  /** Initial document state `{ layers, root, generatedCss }` in local/client-owned mode */
  data?: Partial<YcodeData>;
  /** Fires whenever layers/content change in local mode */
  onChange?: (data: YcodeData) => void;
  /** Fires when the user clicks Publish in local mode */
  onPublish?: (data: YcodeData) => void | Promise<void>;
  /** Optional UI overrides (headerTitle, headerActions, hidePagesTab, hidePublish) */
  overrides?: YcodeOverrides;
  /** Optional live preview URL shown in the header bar */
  previewUrl?: string;
  /** Explicit AI endpoint override (typically supplied by `createAiPlugin({ host })`) */
  aiEndpoint?: string;
  /** `'local'` (default when `apiBasePath` is omitted) or `'remote'` */
  mode?: YcodeSdkMode;
  /** Hide the multi-page switcher in the left sidebar (defaults to `true` in `'local'` mode) */
  singleDocument?: boolean;
  /** Legacy remote backend URL path of the Ycode API route handler (e.g. `'/api/ycode'`) */
  apiBasePath?: string;
  /** Route path where this studio is mounted (used for query-param URL routing) */
  studioBasePath?: string;
  /** Route path prefix where published pages render (default: '') */
  previewBasePath?: string;
  /** Optional multi-tenant identifier sent via `x-ycode-tenant-id` header */
  tenantId?: string;
  /** Optional site identifier sent via `x-ycode-site-id` header */
  siteId?: string;
  /** Additional request headers attached to Ycode API / AI calls */
  headers?: Record<string, string>;
  /** Client plugins registered with the studio (e.g. `[createAiPlugin({ host: '/api/ycode-ai' })]`) */
  plugins?: YcodeReactPlugin[];
  /** Custom inline React blocks registered directly on the studio (merged with `config.components`) */
  blocks?: InlineBlockConfig[];
  /** Studio UI color scheme (default: 'dark') */
  theme?: 'dark' | 'light';
  /** Extra CSS classes for the outer studio root container */
  className?: string;
}

export type YcodeProps<
   
  TConfig extends YcodeConfig<any> = YcodeConfig<any>,
> = YcodeStudioProps<TConfig>;

function updateLayerRecursive(
  layers: Layer[],
  layerId: string,
  patch: Record<string, unknown>,
): Layer[] {
  return layers.map((layer) => {
    if (layer.id === layerId) {
      return { ...layer, ...patch } as Layer;
    }
    if (layer.children?.length) {
      return {
        ...layer,
        children: updateLayerRecursive(layer.children, layerId, patch),
      };
    }
    return layer;
  });
}

function removeLayerRecursive(layers: Layer[], layerId: string): Layer[] {
  return layers
    .filter((layer) => layer.id !== layerId)
    .map((layer) =>
      layer.children?.length
        ? { ...layer, children: removeLayerRecursive(layer.children, layerId) }
        : layer,
    );
}

function findLayerRecursive(layers: Layer[], layerId: string): Layer | null {
  for (const layer of layers) {
    if (layer.id === layerId) return layer;
    if (layer.children?.length) {
      const found = findLayerRecursive(layer.children, layerId);
      if (found) return found;
    }
  }
  return null;
}

function appendChildRecursive(
  layers: Layer[],
  parentId: string | null | undefined,
  child: Layer,
): Layer[] {
  if (!parentId) {
    return [...layers, child];
  }
  let attached = false;
  const walk = (list: Layer[]): Layer[] =>
    list.map((layer) => {
      if (layer.id === parentId) {
        attached = true;
        return { ...layer, children: [...(layer.children ?? []), child] };
      }
      if (layer.children?.length) {
        return { ...layer, children: walk(layer.children) };
      }
      return layer;
    });
  const next = walk(layers);
  return attached ? next : [...next, child];
}

function buildStudioPluginApi(
  runtimeBlocks: ReturnType<typeof configureYcodeSdk>['blocks'],
) {
  return createStudioPluginApi({
    getPages: () => usePagesStore.getState().pages,
    getActivePage: () => {
      const { currentPageId } = useEditorStore.getState();
      const { pages } = usePagesStore.getState();
      return pages.find((p) => p.id === currentPageId) ?? null;
    },
    getActiveLayers: () => {
      const { currentPageId } = useEditorStore.getState();
      if (!currentPageId) return [];
      return usePagesStore.getState().draftsByPageId[currentPageId]?.layers ?? [];
    },
    getSelectedLayer: () => {
      const { currentPageId, selectedLayerId } = useEditorStore.getState();
      if (!currentPageId || !selectedLayerId) return null;
      const layers = usePagesStore.getState().draftsByPageId[currentPageId]?.layers ?? [];
      return findLayerRecursive(layers, selectedLayerId);
    },
    setActivePage: (pageId) => useEditorStore.getState().setCurrentPageId(pageId),
    selectLayer: (layerId) => useEditorStore.getState().setSelectedLayerId(layerId),
    setBreakpoint: (bp) => useEditorStore.getState().setActiveBreakpoint(bp),
    addBlock: (blockType, props, parentId) => {
      const { currentPageId } = useEditorStore.getState();
      const def = runtimeBlocks.find((b) => b.type === blockType);
      const layer = createBlockLayer(def ?? { type: blockType, label: blockType }, props) as unknown as Layer;
      if (currentPageId) {
        const current = usePagesStore.getState().draftsByPageId[currentPageId]?.layers ?? [];
        usePagesStore
          .getState()
          .setDraftLayers(currentPageId, appendChildRecursive(current, parentId, layer));
      }
      return layer;
    },
    addLayer: (name, parentId, overrides) => {
      const { currentPageId } = useEditorStore.getState();
      const layer = {
        id: `layer-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        name,
        classes: '',
        ...(overrides ?? {}),
      } as Layer;
      if (currentPageId) {
        const current = usePagesStore.getState().draftsByPageId[currentPageId]?.layers ?? [];
        usePagesStore
          .getState()
          .setDraftLayers(currentPageId, appendChildRecursive(current, parentId, layer));
      }
      return layer;
    },
    updateLayer: (layerId, patch) => {
      const { currentPageId } = useEditorStore.getState();
      if (!currentPageId) return;
      const current = usePagesStore.getState().draftsByPageId[currentPageId]?.layers ?? [];
      usePagesStore
        .getState()
        .setDraftLayers(currentPageId, updateLayerRecursive(current, layerId, patch));
    },
    removeLayer: (layerId) => {
      const { currentPageId } = useEditorStore.getState();
      if (!currentPageId) return;
      const current = usePagesStore.getState().draftsByPageId[currentPageId]?.layers ?? [];
      usePagesStore
        .getState()
        .setDraftLayers(currentPageId, removeLayerRecursive(current, layerId));
    },
    replaceActivePageLayers: (layers) => {
      const { currentPageId } = useEditorStore.getState();
      if (!currentPageId) return;
      usePagesStore.getState().setDraftLayers(currentPageId, layers as Layer[]);
    },
    saveActivePage: async () => {
      const { currentPageId } = useEditorStore.getState();
      if (currentPageId) {
        await usePagesStore.getState().saveDraft(currentPageId);
      }
    },
    publishActivePage: async () => {
      const { currentPageId } = useEditorStore.getState();
      if (currentPageId) {
        await usePagesStore.getState().publishPage(currentPageId);
      }
    },
  });
}

export function Ycode<
   
  TConfig extends YcodeConfig<any> = YcodeConfig<any>,
>({
  config,
  data,
  onChange,
  onPublish,
  overrides,
  previewUrl,
  aiEndpoint,
  mode,
  singleDocument,
  apiBasePath,
  studioBasePath = '/studio',
  previewBasePath = '',
  tenantId,
  siteId,
  headers,
  plugins,
  blocks,
  theme = 'dark',
  className,
}: YcodeProps<TConfig>) {
  const resolvedMode: YcodeSdkMode = mode ?? (apiBasePath ? 'remote' : 'local');
  const mergedBlocks = useMemo(
    () => [...configToBlocks(config), ...(blocks ?? [])],
    [config, blocks],
  );
  const componentCategories = useMemo(() => resolveConfigCategories(config), [config]);

  const onChangeRef = useRef(onChange);
  const onPublishRef = useRef(onPublish);
  onChangeRef.current = onChange;
  onPublishRef.current = onPublish;

  const stableOnChange = useMemo(
    () => (nextData: YcodeRuntimeData) => onChangeRef.current?.(nextData as YcodeData),
    [],
  );
  const stableOnPublish = useMemo(
    () => (nextData: YcodeRuntimeData) => onPublishRef.current?.(nextData as YcodeData),
    [],
  );

  // Seed local document state synchronously when in local mode before child stores hydrate
  const seededRef = useRef(false);
  if (resolvedMode === 'local' && !seededRef.current) {
    seededRef.current = true;
    initLocalDocumentState(
      data as Partial<YcodeRuntimeData> | undefined,
      overrides?.headerTitle,
      {
        includePasswordProtection: Boolean(
          plugins?.some((plugin) => plugin.id === 'password-protection'),
        ),
      },
    );
  }

  // Configure synchronously before child effects/renders read runtime config.
  const runtimeCfg = configureYcodeSdk({
    embedded: true,
    mode: resolvedMode,
    singleDocument: singleDocument ?? false,
    apiBasePath: apiBasePath ?? '/api/ycode',
    aiEndpoint,
    studioBasePath,
    previewBasePath,
    previewUrl,
    tenantId,
    siteId,
    headers,
    plugins,
    blocks: mergedBlocks,
    componentCategories,
    overrides: overrides as Parameters<typeof configureYcodeSdk>[0]['overrides'],
    data: data as Partial<YcodeRuntimeData> | undefined,
    onChange: stableOnChange,
    onPublish: stableOnPublish,
  });

  // Install fetch interceptor idempotently so initial child effects rewrite/handle `/ycode/api/*`.
  if (typeof window !== 'undefined') {
    ensureYcodeFetchInterceptor();
  }

  useLayoutEffect(() => {
    acquireYcodeSdkSession({
      mode: resolvedMode,
      singleDocument: singleDocument ?? false,
      apiBasePath: apiBasePath ?? '/api/ycode',
      aiEndpoint,
      studioBasePath,
      previewBasePath,
      previewUrl,
      tenantId,
      siteId,
      headers,
      plugins,
      blocks: mergedBlocks,
      componentCategories,
      overrides: overrides as Parameters<typeof configureYcodeSdk>[0]['overrides'],
      data: data as Partial<YcodeRuntimeData> | undefined,
      onChange: stableOnChange,
      onPublish: stableOnPublish,
    });
    return () => {
      releaseYcodeSdkSession();
    };
  }, [
    resolvedMode,
    singleDocument,
    apiBasePath,
    aiEndpoint,
    studioBasePath,
    previewBasePath,
    previewUrl,
    tenantId,
    siteId,
    headers,
    plugins,
    mergedBlocks,
    componentCategories,
    overrides,
    data,
    stableOnChange,
    stableOnPublish,
  ]);

  useEffect(() => {
    const htmlEl = document.documentElement;
    const hadDark = htmlEl.classList.contains('dark');
    const hadLightClass = htmlEl.classList.contains('ycode-studio-light');

    htmlEl.classList.add('ycode-studio-active');
    if (theme === 'dark') {
      htmlEl.classList.add('dark');
      htmlEl.classList.remove('ycode-studio-light');
    } else {
      htmlEl.classList.remove('dark');
      htmlEl.classList.add('ycode-studio-light');
    }

    return () => {
      htmlEl.classList.remove('ycode-studio-active');
      if (!hadDark) htmlEl.classList.remove('dark');
      else htmlEl.classList.add('dark');
      if (!hadLightClass) htmlEl.classList.remove('ycode-studio-light');
    };
  }, [theme]);

  useEffect(() => {
    const api = buildStudioPluginApi(runtimeCfg.blocks);
    const cleanups: Array<() => void> = [];
    for (const plugin of runtimeCfg.plugins) {
      const cleanup = plugin.client?.onMount?.(api);
      if (typeof cleanup === 'function') {
        cleanups.push(cleanup);
      }
    }
    return () => {
      for (const cleanup of cleanups) {
        cleanup();
      }
    };
  }, [runtimeCfg.blocks, runtimeCfg.plugins]);

  const themeClasses = theme === 'dark' ? 'dark' : 'ycode-studio-light';

  return (
    <div
      className={[
        'ycode-studio-root',
        themeClasses,
        'h-full w-full bg-background text-foreground font-sans antialiased text-xs',
        className ?? '',
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <Suspense fallback={null}>
        <YCodeBuilder />
      </Suspense>
    </div>
  );
}

/** Backward-compatible alias for `<Ycode />` */
export const YcodeStudio = Ycode;
