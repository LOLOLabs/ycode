import React, { createContext, useContext, useEffect, useMemo, useRef } from 'react';
import { useStore } from 'zustand';
import { createYcodeClient, PluginRegistry } from '@lololabs/ycode-core';
import type {
  Layer,
  Page,
  YcodeBlockDefinition,
  YcodeClient,
  YcodeProjectData,
} from '@lololabs/ycode-core';
import { createBuilderStore } from '../store/create-builder-store';
import type { YcodeBuilderState, YcodeBuilderStore } from '../store/create-builder-store';
import type {
  InlineBlockConfig,
  YcodeBlockRenderProps,
  YcodeBuilderApi,
  YcodeReactPlugin,
} from '../plugins/types';

export interface YcodeProviderProps {
  children: React.ReactNode;
  plugins?: YcodeReactPlugin[];
  blocks?: InlineBlockConfig[];
  initialData?: Partial<YcodeProjectData>;
  apiBasePath?: string;
  tenantId?: string;
  siteId?: string;
  headers?: Record<string, string>;
  onChange?: (data: YcodeProjectData) => void;
  onSave?: (payload: {
    page: Page;
    layers: Layer[];
    projectData: YcodeProjectData;
  }) => Promise<void> | void;
  onPublish?: (payload: {
    page: Page;
    layers: Layer[];
    projectData: YcodeProjectData;
  }) => Promise<void> | void;
}

interface YcodeContextValue {
  store: YcodeBuilderStore;
  registry: PluginRegistry;
  plugins: YcodeReactPlugin[];
  blockRenderers: Record<string, React.ComponentType<YcodeBlockRenderProps>>;
  allBlocks: YcodeBlockDefinition[];
  client: YcodeClient | null;
  api: YcodeBuilderApi;
}

const YcodeContext = createContext<YcodeContextValue | null>(null);

export function YcodeProvider({
  children,
  plugins = [],
  blocks = [],
  initialData,
  apiBasePath,
  tenantId,
  siteId,
  headers,
  onChange,
  onSave,
  onPublish,
}: YcodeProviderProps) {
  const inlinePlugin: YcodeReactPlugin | null = useMemo(() => {
    if (blocks.length === 0) return null;
    const renderers: Record<string, React.ComponentType<YcodeBlockRenderProps>> = {};
    const defs: YcodeBlockDefinition[] = [];
    for (const block of blocks) {
      const { render, ...def } = block;
      defs.push(def);
      renderers[block.type] = render;
    }
    return {
      id: '__host-blocks__',
      name: 'Host Blocks',
      blocks: defs,
      client: { blockRenderers: renderers },
    };
  }, [blocks]);

  const effectivePlugins = useMemo(
    () => (inlinePlugin ? [...plugins, inlinePlugin] : plugins),
    [plugins, inlinePlugin],
  );

  const registry = useMemo(() => new PluginRegistry(effectivePlugins), [effectivePlugins]);

  const blockRenderers = useMemo(() => {
    const map: Record<string, React.ComponentType<YcodeBlockRenderProps>> = {};
    for (const plugin of effectivePlugins) {
      if (plugin.client?.blockRenderers) {
        Object.assign(map, plugin.client.blockRenderers);
      }
    }
    return map;
  }, [effectivePlugins]);

  const client = useMemo(
    () =>
      apiBasePath
        ? createYcodeClient({ basePath: apiBasePath, tenantId, siteId, headers })
        : null,
    [apiBasePath, tenantId, siteId, headers],
  );

  const callbacksRef = useRef({ onChange, onSave, onPublish, registry });
  callbacksRef.current = { onChange, onSave, onPublish, registry };

  const storeRef = useRef<YcodeBuilderStore | null>(null);
  if (!storeRef.current) {
    storeRef.current = createBuilderStore(initialData, {
      client,
      getBlockDefinition: (type) => callbacksRef.current.registry.getBlock(type),
      onChange: (data) => callbacksRef.current.onChange?.(data),
      onSave: (payload) => callbacksRef.current.onSave?.(payload),
      onPublish: (payload) => callbacksRef.current.onPublish?.(payload),
    });
  }

  const store = storeRef.current;

  const api = useMemo<YcodeBuilderApi>(
    () => ({
      getPages: () => store.getState().pages,
      getActivePage: () => {
        const s = store.getState();
        return s.pages.find((p) => p.id === s.activePageId) ?? null;
      },
      getActiveLayers: () => {
        const s = store.getState();
        return s.pageLayers[s.activePageId]?.layers ?? [];
      },
      getSelectedLayer: () => {
        const s = store.getState();
        if (!s.selectedLayerId) return null;
        const layers = s.pageLayers[s.activePageId]?.layers ?? [];
        const walk = (nodes: Layer[]): Layer | null => {
          for (const n of nodes) {
            if (n.id === s.selectedLayerId) return n;
            if (n.children?.length) {
              const found = walk(n.children);
              if (found) return found;
            }
          }
          return null;
        };
        return walk(layers);
      },
      setActivePage: (id) => {
        void store.getState().setActivePage(id);
      },
      selectLayer: (id) => store.getState().selectLayer(id),
      setBreakpoint: (bp) => store.getState().setBreakpoint(bp),
      setLeftTab: (tab) => store.getState().setLeftTab(tab),
      setRightTab: (tab) => store.getState().setRightTab(tab),
      addLayer: (name, parentId, overrides) =>
        store.getState().addLayer(name, parentId, overrides),
      addBlock: (blockType, props, parentId) =>
        store.getState().addBlock(blockType, props, parentId),
      updateLayer: (id, patch) => store.getState().updateLayer(id, patch),
      updateLayerText: (id, text) => store.getState().updateLayerText(id, text),
      removeLayer: (id) => store.getState().removeLayer(id),
      replaceActivePageLayers: (layers) => store.getState().replaceActivePageLayers(layers),
      applyExternalPageChange: (pageId, layers, layersBefore) =>
        store.getState().applyExternalPageChange(pageId, layers, layersBefore),
      undo: () => store.getState().undo(),
      redo: () => store.getState().redo(),
      undoLastAiTurn: () => {
        void store.getState().undoLastAiTurn();
      },
      saveActivePage: () => store.getState().saveActivePage(),
      publishActivePage: () => store.getState().publishActivePage(),
      exportProjectData: () => store.getState().exportProjectData(),
    }),
    [store],
  );

  useEffect(() => {
    if (client) {
      void store.getState().hydrateFromApi();
    }
  }, [client, store]);

  useEffect(() => {
    const cleanups: Array<() => void> = [];
    for (const plugin of effectivePlugins) {
      const cleanup = plugin.client?.onMount?.(api);
      if (typeof cleanup === 'function') {
        cleanups.push(cleanup);
      }
    }
    return () => {
      for (const fn of cleanups) fn();
    };
  }, [effectivePlugins, api]);

  const value = useMemo<YcodeContextValue>(
    () => ({
      store,
      registry,
      plugins: effectivePlugins,
      blockRenderers,
      allBlocks: registry.getAllBlocks(),
      client,
      api,
    }),
    [store, registry, effectivePlugins, blockRenderers, client, api],
  );

  return <YcodeContext.Provider value={value}>{children}</YcodeContext.Provider>;
}

export function useYcodeContext(): YcodeContextValue {
  const ctx = useContext(YcodeContext);
  if (!ctx) {
    throw new Error('useYcode* hooks must be called inside <YcodeProvider>.');
  }
  return ctx;
}

export function useYcodeStore<T>(selector: (state: YcodeBuilderState) => T): T {
  const { store } = useYcodeContext();
  return useStore(store, selector);
}

export function useYcodeBuilderApi(): YcodeBuilderApi {
  return useYcodeContext().api;
}

export function useYcodeClient(): YcodeClient | null {
  return useYcodeContext().client;
}

export interface UseYcodePluginsResult {
  plugins: YcodeReactPlugin[];
  blocks: YcodeBlockDefinition[];
  blockRenderers: Record<string, React.ComponentType<YcodeBlockRenderProps>>;
}

export function useYcodePlugins(): UseYcodePluginsResult {
  const { plugins, allBlocks, blockRenderers } = useYcodeContext();
  return { plugins, blocks: allBlocks, blockRenderers };
}
