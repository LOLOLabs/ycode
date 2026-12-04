import { createStore } from 'zustand/vanilla';
import {
  cloneLayerTree,
  createBlockLayer,
  createLayer,
  createStarterPageLayers,
  createStarterProjectData,
  duplicateLayerById,
  findLayerById,
  generateId,
  insertLayer,
  moveLayer,
  removeLayerById,
  setLayerText,
  updateLayerById,
} from '@lololabs/ycode-core';
import type {
  Breakpoint,
  Component,
  Layer,
  LayerStyle,
  Page,
  PageLayers,
  YcodeBlockDefinition,
  YcodeClient,
  YcodeProjectData,
} from '@lololabs/ycode-core';

export interface BuilderStoreCallbacks {
  client?: YcodeClient | null;
  getBlockDefinition?: (type: string) => YcodeBlockDefinition | undefined;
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

export interface YcodeBuilderState {
  pages: Page[];
  activePageId: string;
  pageLayers: Record<string, PageLayers>;
  publishedPageLayers: Record<string, PageLayers>;
  components: Component[];
  layerStyles: LayerStyle[];
  selectedLayerId: string | null;
  hoveredLayerId: string | null;
  breakpoint: Breakpoint;
  previewMode: boolean;
  leftTab: string;
  rightTab: string;
  isDirty: boolean;
  isSaving: boolean;
  isPublishing: boolean;
  isLoading: boolean;
  error: string | null;
  history: {
    past: Layer[][];
    future: Layer[][];
  };
  lastAiTurnUndo: {
    pageId: string;
    layersBefore: Layer[];
  } | null;

  setActivePage: (pageId: string) => Promise<void>;
  createPage: (name: string, slug: string) => Promise<Page | null>;
  deletePage: (pageId: string) => Promise<void>;
  selectLayer: (layerId: string | null) => void;
  hoverLayer: (layerId: string | null) => void;
  setBreakpoint: (breakpoint: Breakpoint) => void;
  setPreviewMode: (preview: boolean) => void;
  setLeftTab: (tab: string) => void;
  setRightTab: (tab: string) => void;
  addLayer: (name: string, parentId?: string | null, overrides?: Partial<Layer>) => Layer;
  addBlock: (
    blockType: string,
    props?: Record<string, unknown>,
    parentId?: string | null,
  ) => Layer | null;
  updateLayer: (layerId: string, patch: Partial<Layer>) => void;
  updateLayerClasses: (layerId: string, classes: string) => void;
  updateLayerText: (layerId: string, text: string) => void;
  updateLayerBlockProps: (layerId: string, propsPatch: Record<string, unknown>) => void;
  removeLayer: (layerId: string) => void;
  duplicateLayer: (layerId: string) => void;
  moveLayer: (layerId: string, targetParentId: string | null, targetIndex?: number) => void;
  replaceActivePageLayers: (layers: Layer[]) => void;
  applyExternalPageChange: (pageId: string, layers: Layer[], layersBefore?: Layer[], generatedCss?: string) => void;
  undo: () => void;
  redo: () => void;
  undoLastAiTurn: () => Promise<void>;
  saveActivePage: () => Promise<void>;
  publishActivePage: () => Promise<void>;
  hydrateFromApi: () => Promise<void>;
  exportProjectData: () => YcodeProjectData;
}

const MAX_HISTORY = 50;

function normalizeInitialData(initial?: Partial<YcodeProjectData>): YcodeProjectData {
  if (!initial || !initial.pages || initial.pages.length === 0) {
    return createStarterProjectData();
  }
  return {
    pages: structuredClone(initial.pages),
    pageLayers: structuredClone(initial.pageLayers ?? {}),
    publishedPageLayers: structuredClone(initial.publishedPageLayers ?? {}),
    components: structuredClone(initial.components ?? []),
    layerStyles: structuredClone(initial.layerStyles ?? []),
    colorVariables: structuredClone(initial.colorVariables ?? []),
    settings: structuredClone(initial.settings ?? {}),
  };
}

export type YcodeBuilderStore = ReturnType<typeof createBuilderStore>;

export function createBuilderStore(
  initialData: Partial<YcodeProjectData> | undefined,
  callbacks: BuilderStoreCallbacks,
) {
  const seed = normalizeInitialData(initialData);
  const firstPageId = seed.pages[0]?.id ?? 'page_home';

  return createStore<YcodeBuilderState>((set, get) => {
    const buildProjectSnapshot = (): YcodeProjectData => {
      const s = get();
      return {
        pages: structuredClone(s.pages),
        pageLayers: structuredClone(s.pageLayers),
        publishedPageLayers: structuredClone(s.publishedPageLayers),
        components: structuredClone(s.components),
        layerStyles: structuredClone(s.layerStyles),
        colorVariables: [],
        settings: {},
      };
    };

    const commitLayers = (nextLayers: Layer[], recordHistory = true) => {
      const state = get();
      const pageId = state.activePageId;
      const existing = state.pageLayers[pageId];
      const prevLayers = existing?.layers ?? [];
      const now = new Date().toISOString();

      const nextHistory = recordHistory
        ? {
          past: [...state.history.past.slice(-(MAX_HISTORY - 1)), cloneLayerTree(prevLayers)],
          future: [],
        }
        : state.history;

      set({
        pageLayers: {
          ...state.pageLayers,
          [pageId]: {
            id: existing?.id ?? `pl_${pageId}_draft`,
            page_id: pageId,
            layers: nextLayers,
            is_published: false,
            generated_css: existing?.generated_css,
            created_at: existing?.created_at ?? now,
            updated_at: now,
            deleted_at: null,
          },
        },
        history: nextHistory,
        isDirty: true,
      });

      callbacks.onChange?.(buildProjectSnapshot());
    };

    const getTargetParentId = (): string | null => {
      const state = get();
      const activeLayers = state.pageLayers[state.activePageId]?.layers ?? [];
      if (state.selectedLayerId) {
        const selected = findLayerById(activeLayers, state.selectedLayerId);
        if (selected) {
          if (selected.name === 'body' || selected.name === 'section' || selected.name === 'div') {
            return selected.id;
          }
        }
      }
      const body = activeLayers.find((l) => l.name === 'body' || l.id === 'body');
      return body?.id ?? null;
    };

    return {
      pages: seed.pages,
      activePageId: firstPageId,
      pageLayers: seed.pageLayers,
      publishedPageLayers: seed.publishedPageLayers ?? {},
      components: seed.components,
      layerStyles: seed.layerStyles,
      selectedLayerId: null,
      hoveredLayerId: null,
      breakpoint: 'desktop',
      previewMode: false,
      leftTab: 'layers',
      rightTab: 'design',
      isDirty: false,
      isSaving: false,
      isPublishing: false,
      isLoading: Boolean(callbacks.client),
      error: null,
      history: { past: [], future: [] },
      lastAiTurnUndo: null,

      async setActivePage(pageId) {
        set({
          activePageId: pageId,
          selectedLayerId: null,
          hoveredLayerId: null,
          history: { past: [], future: [] },
        });
        if (callbacks.client && !get().pageLayers[pageId]) {
          try {
            const pl = await callbacks.client.getPageLayers(pageId);
            set((state) => ({
              pageLayers: { ...state.pageLayers, [pageId]: pl },
            }));
          } catch (err) {
            set({ error: err instanceof Error ? err.message : 'Failed to load page layers' });
          }
        }
      },

      async createPage(name, slug) {
        try {
          if (callbacks.client) {
            const { page, pageLayers } = await callbacks.client.createPage({ name, slug });
            set((state) => ({
              pages: [...state.pages, page],
              pageLayers: { ...state.pageLayers, [page.id]: pageLayers },
              activePageId: page.id,
              selectedLayerId: null,
              history: { past: [], future: [] },
            }));
            return page;
          }

          const now = new Date().toISOString();
          const id = generateId('page');
          const normalizedSlug = slug.startsWith('/') ? slug : `/${slug}`;
          const page: Page = {
            id,
            name,
            slug: normalizedSlug,
            page_folder_id: null,
            order: get().pages.length,
            depth: 0,
            is_index: normalizedSlug === '/',
            is_dynamic: false,
            error_page: null,
            settings: { seo: { title: name } },
            is_published: false,
            is_publishable: true,
            created_at: now,
            updated_at: now,
            deleted_at: null,
          };
          const pl: PageLayers = {
            id: `pl_${id}_draft`,
            page_id: id,
            layers: createStarterPageLayers(),
            is_published: false,
            created_at: now,
            updated_at: now,
            deleted_at: null,
          };
          set((state) => ({
            pages: [...state.pages, page],
            pageLayers: { ...state.pageLayers, [id]: pl },
            activePageId: id,
            selectedLayerId: null,
            history: { past: [], future: [] },
          }));
          callbacks.onChange?.(buildProjectSnapshot());
          return page;
        } catch (err) {
          set({ error: err instanceof Error ? err.message : 'Failed to create page' });
          return null;
        }
      },

      async deletePage(pageId) {
        const state = get();
        if (state.pages.length <= 1) return;
        if (callbacks.client) {
          await callbacks.client.deletePage(pageId);
        }
        const remaining = state.pages.filter((p) => p.id !== pageId);
        const nextActive = state.activePageId === pageId ? remaining[0].id : state.activePageId;
        const nextPageLayers = { ...state.pageLayers };
        delete nextPageLayers[pageId];
        set({
          pages: remaining,
          pageLayers: nextPageLayers,
          activePageId: nextActive,
          selectedLayerId: null,
        });
        callbacks.onChange?.(buildProjectSnapshot());
      },

      selectLayer(layerId) {
        set({ selectedLayerId: layerId });
      },

      hoverLayer(layerId) {
        set({ hoveredLayerId: layerId });
      },

      setBreakpoint(breakpoint) {
        set({ breakpoint });
      },

      setPreviewMode(previewMode) {
        set({ previewMode, selectedLayerId: previewMode ? null : get().selectedLayerId });
      },

      setLeftTab(leftTab) {
        set({ leftTab });
      },

      setRightTab(rightTab) {
        set({ rightTab });
      },

      addLayer(name, parentId, overrides = {}) {
        const state = get();
        const activeLayers = state.pageLayers[state.activePageId]?.layers ?? [];
        const layer = createLayer(name, overrides);
        const target = parentId === undefined ? getTargetParentId() : parentId;
        const next = insertLayer(activeLayers, target, layer);
        commitLayers(next);
        set({ selectedLayerId: layer.id });
        return layer;
      },

      addBlock(blockType, props, parentId) {
        const blockDef = callbacks.getBlockDefinition?.(blockType);
        if (!blockDef) return null;
        const state = get();
        const activeLayers = state.pageLayers[state.activePageId]?.layers ?? [];
        const layer = createBlockLayer(blockDef, props);
        const target = parentId === undefined ? getTargetParentId() : parentId;
        const next = insertLayer(activeLayers, target, layer);
        commitLayers(next);
        set({ selectedLayerId: layer.id });
        return layer;
      },

      updateLayer(layerId, patch) {
        const activeLayers = get().pageLayers[get().activePageId]?.layers ?? [];
        const next = updateLayerById(activeLayers, layerId, (l) => ({ ...l, ...patch }));
        commitLayers(next);
      },

      updateLayerClasses(layerId, classes) {
        const activeLayers = get().pageLayers[get().activePageId]?.layers ?? [];
        const next = updateLayerById(activeLayers, layerId, (l) => ({ ...l, classes }));
        commitLayers(next);
      },

      updateLayerText(layerId, text) {
        const activeLayers = get().pageLayers[get().activePageId]?.layers ?? [];
        const next = updateLayerById(activeLayers, layerId, (l) => setLayerText(l, text));
        commitLayers(next);
      },

      updateLayerBlockProps(layerId, propsPatch) {
        const activeLayers = get().pageLayers[get().activePageId]?.layers ?? [];
        const next = updateLayerById(activeLayers, layerId, (l) => ({
          ...l,
          blockProps: { ...(l.blockProps ?? {}), ...propsPatch },
        }));
        commitLayers(next);
      },

      removeLayer(layerId) {
        const state = get();
        const activeLayers = state.pageLayers[state.activePageId]?.layers ?? [];
        const target = findLayerById(activeLayers, layerId);
        if (!target || target.name === 'body') return;
        const next = removeLayerById(activeLayers, layerId);
        commitLayers(next);
        if (state.selectedLayerId === layerId) {
          set({ selectedLayerId: null });
        }
      },

      duplicateLayer(layerId) {
        const activeLayers = get().pageLayers[get().activePageId]?.layers ?? [];
        const { layers: next, duplicatedId } = duplicateLayerById(activeLayers, layerId);
        if (!duplicatedId) return;
        commitLayers(next);
        set({ selectedLayerId: duplicatedId });
      },

      moveLayer(layerId, targetParentId, targetIndex) {
        const activeLayers = get().pageLayers[get().activePageId]?.layers ?? [];
        const next = moveLayer(activeLayers, layerId, targetParentId, targetIndex);
        if (next !== activeLayers) {
          commitLayers(next);
        }
      },

      replaceActivePageLayers(layers) {
        commitLayers(cloneLayerTree(layers));
      },

      applyExternalPageChange(pageId, layers, layersBefore, generatedCss) {
        const state = get();
        const existing = state.pageLayers[pageId];
        const now = new Date().toISOString();
        set({
          pageLayers: {
            ...state.pageLayers,
            [pageId]: {
              id: existing?.id ?? `pl_${pageId}_draft`,
              page_id: pageId,
              layers: cloneLayerTree(layers),
              is_published: false,
              generated_css: generatedCss ?? existing?.generated_css,
              created_at: existing?.created_at ?? now,
              updated_at: now,
              deleted_at: null,
            },
          },
          lastAiTurnUndo: layersBefore
            ? { pageId, layersBefore: cloneLayerTree(layersBefore) }
            : state.lastAiTurnUndo,
          isDirty: false,
        });
        callbacks.onChange?.(buildProjectSnapshot());
      },

      undo() {
        const state = get();
        if (state.history.past.length === 0) return;
        const pageId = state.activePageId;
        const existing = state.pageLayers[pageId];
        const current = existing?.layers ?? [];
        const previous = state.history.past[state.history.past.length - 1];
        const nextPast = state.history.past.slice(0, -1);

        set({
          pageLayers: {
            ...state.pageLayers,
            [pageId]: {
              ...(existing ?? {
                id: `pl_${pageId}_draft`,
                page_id: pageId,
                is_published: false,
                created_at: new Date().toISOString(),
                deleted_at: null,
              }),
              layers: previous,
              updated_at: new Date().toISOString(),
            },
          },
          history: {
            past: nextPast,
            future: [cloneLayerTree(current), ...state.history.future].slice(0, MAX_HISTORY),
          },
          isDirty: true,
        });
        callbacks.onChange?.(buildProjectSnapshot());
      },

      redo() {
        const state = get();
        if (state.history.future.length === 0) return;
        const pageId = state.activePageId;
        const existing = state.pageLayers[pageId];
        const current = existing?.layers ?? [];
        const nextLayers = state.history.future[0];
        const nextFuture = state.history.future.slice(1);

        set({
          pageLayers: {
            ...state.pageLayers,
            [pageId]: {
              ...(existing ?? {
                id: `pl_${pageId}_draft`,
                page_id: pageId,
                is_published: false,
                created_at: new Date().toISOString(),
                deleted_at: null,
              }),
              layers: nextLayers,
              updated_at: new Date().toISOString(),
            },
          },
          history: {
            past: [...state.history.past, cloneLayerTree(current)].slice(-MAX_HISTORY),
            future: nextFuture,
          },
          isDirty: true,
        });
        callbacks.onChange?.(buildProjectSnapshot());
      },

      async undoLastAiTurn() {
        const undoState = get().lastAiTurnUndo;
        if (!undoState) return;
        const { pageId, layersBefore } = undoState;
        const state = get();
        const existing = state.pageLayers[pageId];
        set({
          pageLayers: {
            ...state.pageLayers,
            [pageId]: {
              ...(existing ?? {
                id: `pl_${pageId}_draft`,
                page_id: pageId,
                is_published: false,
                created_at: new Date().toISOString(),
                deleted_at: null,
              }),
              layers: cloneLayerTree(layersBefore),
              updated_at: new Date().toISOString(),
            },
          },
          lastAiTurnUndo: null,
        });
        if (callbacks.client) {
          await callbacks.client.savePageLayers(pageId, layersBefore);
        }
        callbacks.onChange?.(buildProjectSnapshot());
      },

      async saveActivePage() {
        const state = get();
        const page = state.pages.find((p) => p.id === state.activePageId);
        const layers = state.pageLayers[state.activePageId]?.layers ?? [];
        if (!page) return;
        set({ isSaving: true, error: null });
        try {
          if (callbacks.client) {
            const saved = await callbacks.client.savePageLayers(page.id, layers);
            set((s) => ({
              pageLayers: { ...s.pageLayers, [page.id]: saved },
            }));
          }
          await callbacks.onSave?.({
            page,
            layers,
            projectData: buildProjectSnapshot(),
          });
          set({ isDirty: false });
        } catch (err) {
          set({ error: err instanceof Error ? err.message : 'Save failed' });
        } finally {
          set({ isSaving: false });
        }
      },

      async publishActivePage() {
        const state = get();
        const page = state.pages.find((p) => p.id === state.activePageId);
        const layers = state.pageLayers[state.activePageId]?.layers ?? [];
        if (!page) return;
        set({ isPublishing: true, error: null });
        try {
          if (callbacks.client) {
            await callbacks.client.savePageLayers(page.id, layers);
            const result = await callbacks.client.publishPage(page.id);
            set((s) => ({
              pages: s.pages.map((p) => (p.id === page.id ? result.page : p)),
              publishedPageLayers: { ...s.publishedPageLayers, [page.id]: result.pageLayers },
              isDirty: false,
            }));
          } else {
            const now = new Date().toISOString();
            const pubPage: Page = { ...page, is_published: true, updated_at: now };
            const pubLayers: PageLayers = {
              id: `pl_${page.id}_pub`,
              page_id: page.id,
              layers: cloneLayerTree(layers),
              is_published: true,
              created_at: now,
              updated_at: now,
              deleted_at: null,
            };
            set((s) => ({
              pages: s.pages.map((p) => (p.id === page.id ? pubPage : p)),
              publishedPageLayers: { ...s.publishedPageLayers, [page.id]: pubLayers },
              isDirty: false,
            }));
          }
          await callbacks.onPublish?.({
            page,
            layers,
            projectData: buildProjectSnapshot(),
          });
        } catch (err) {
          set({ error: err instanceof Error ? err.message : 'Publish failed' });
        } finally {
          set({ isPublishing: false });
        }
      },

      async hydrateFromApi() {
        if (!callbacks.client) return;
        set({ isLoading: true, error: null });
        try {
          const pages = await callbacks.client.listPages();
          if (pages.length === 0) {
            set({ isLoading: false });
            return;
          }
          const activeId = pages.some((p) => p.id === get().activePageId)
            ? get().activePageId
            : pages[0].id;
          const pl = await callbacks.client.getPageLayers(activeId);
          set((s) => ({
            pages,
            activePageId: activeId,
            pageLayers: { ...s.pageLayers, [activeId]: pl },
            isLoading: false,
            isDirty: false,
          }));
        } catch (err) {
          set({
            isLoading: false,
            error: err instanceof Error ? err.message : 'Failed to hydrate from Ycode API',
          });
        }
      },

      exportProjectData: buildProjectSnapshot,
    };
  });
}
