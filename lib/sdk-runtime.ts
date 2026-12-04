import type React from 'react';
import { createStarterPageLayers, type Layer, type YcodeBlockDefinition } from '@lololabs/ycode-core';
import { DEFAULT_ERROR_PAGES } from '@/lib/page-utils';
import type {
  InlineBlockConfig,
  YcodeBlockRenderProps,
  YcodeBuilderApi,
  YcodeReactPlugin,
} from '@lololabs/ycode-react';

export type YcodeSdkMode = 'local' | 'remote';

export interface YcodeRuntimeData {
  layers: Layer[];
  root?: {
    props?: Record<string, unknown>;
    title?: string;
  };
  generatedCss?: string;
   
  pages?: Array<Record<string, any>>;
   
  folders?: Array<Record<string, any>>;
  pageLayers?: Record<string, Layer[]>;
   
  components?: Array<Record<string, any>>;
   
  styles?: Array<Record<string, any>>;
   
  colorVariables?: Array<Record<string, any>>;
}

export interface YcodeRuntimeOverrides {
  headerTitle?: string;
  headerActions?:
    | React.ReactNode
    | ((ctx: {
        data: YcodeRuntimeData;
        isDirty: boolean;
        publish: () => Promise<void>;
      }) => React.ReactNode);
  hidePagesTab?: boolean;
  hidePublish?: boolean;
}

export interface YcodeRuntimeCategoryGroup {
  key: string;
  title: string;
  components: string[];
  defaultExpanded: boolean;
}

export interface YcodeSdkRuntimeConfig {
  embedded: boolean;
  mode: YcodeSdkMode;
  singleDocument: boolean;
  apiBasePath: string;
  aiEndpoint?: string;
  studioBasePath: string;
  previewBasePath?: string;
  previewUrl?: string;
  tenantId?: string;
  siteId?: string;
  headers?: Record<string, string>;
  plugins: YcodeReactPlugin[];
  blocks: YcodeBlockDefinition[];
  blockRenderers: Record<string, React.ComponentType<YcodeBlockRenderProps>>;
  enabledPlugins: Set<string>;
  componentCategories: YcodeRuntimeCategoryGroup[];
  overrides?: YcodeRuntimeOverrides;
  onChange?: (data: YcodeRuntimeData) => void;
  onPublish?: (data: YcodeRuntimeData) => void | Promise<void>;
}

interface LocalDraftPageLayers {
  id: string;
  page_id: string;
  layers: Layer[];
  generated_css: string;
  is_published: boolean;
  created_at: string;
  updated_at: string;
  deleted_at: null;
}

interface LocalDocumentState {
  activePageId: string;
   
  pages: Array<Record<string, any>>;
   
  folders: Array<Record<string, any>>;
   
  components: Array<Record<string, any>>;
   
  styles: Array<Record<string, any>>;
   
  colorVariables: Array<Record<string, any>>;
  draftLayersByPageId: Map<string, LocalDraftPageLayers>;
  publishedLayersByPageId: Map<string, Record<string, unknown>>;
  root: {
    props?: Record<string, unknown>;
    title?: string;
  };
  settings: Map<string, unknown>;
  aiChats: Map<string, Record<string, unknown>>;
  dirty: boolean;
}

const DEFAULT_CONFIG: YcodeSdkRuntimeConfig = {
  embedded: false,
  mode: 'remote',
  singleDocument: false,
  apiBasePath: '/ycode/api',
  studioBasePath: '/ycode',
  plugins: [],
  blocks: [],
  blockRenderers: {},
  enabledPlugins: new Set(),
  componentCategories: [],
};

const LOCAL_GOOGLE_FONTS = [
  { family: 'Inter', variants: ['300', '400', '500', '600', '700', '800'], category: 'sans-serif' },
  { family: 'Plus Jakarta Sans', variants: ['400', '500', '600', '700', '800'], category: 'sans-serif' },
  { family: 'DM Sans', variants: ['400', '500', '600', '700'], category: 'sans-serif' },
  { family: 'Manrope', variants: ['400', '500', '600', '700', '800'], category: 'sans-serif' },
  { family: 'Space Grotesk', variants: ['400', '500', '600', '700'], category: 'sans-serif' },
  { family: 'Outfit', variants: ['400', '500', '600', '700'], category: 'sans-serif' },
  { family: 'Geist', variants: ['400', '500', '600', '700'], category: 'sans-serif' },
  { family: 'Roboto', variants: ['300', '400', '500', '700'], category: 'sans-serif' },
  { family: 'Open Sans', variants: ['400', '500', '600', '700'], category: 'sans-serif' },
  { family: 'Poppins', variants: ['400', '500', '600', '700'], category: 'sans-serif' },
  { family: 'Montserrat', variants: ['400', '500', '600', '700'], category: 'sans-serif' },
  { family: 'Lato', variants: ['400', '700'], category: 'sans-serif' },
  { family: 'Playfair Display', variants: ['400', '500', '600', '700'], category: 'serif' },
  { family: 'Merriweather', variants: ['400', '700'], category: 'serif' },
  { family: 'Lora', variants: ['400', '500', '600', '700'], category: 'serif' },
  { family: 'JetBrains Mono', variants: ['400', '500', '600', '700'], category: 'monospace' },
];

const globalForSdk = globalThis as unknown as {
  __ycodeSdkRuntimeConfig?: YcodeSdkRuntimeConfig;
  __ycodeSdkSessionCount?: number;
  __ycodeSdkRestoreFetch?: (() => void) | null;
  __ycodeSdkTeardownTimer?: ReturnType<typeof setTimeout> | null;
  __ycodeSdkLocalDocState?: LocalDocumentState | null;
};

function normalizeBase(path: string, fallback: string): string {
  const clean = (path || fallback).trim().replace(/\/+$/, '');
  return clean || fallback;
}

function cloneJson<T>(value: T): T {
  return structuredClone(value);
}

function makeLocalId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function makeDraftRecord(
  pageId: string,
  layers: Layer[],
  now: string,
  generatedCss = '',
  isPublished = false,
): LocalDraftPageLayers {
  return {
    id: `pl_${pageId}`,
    page_id: pageId,
    layers: cloneJson(layers),
    generated_css: generatedCss,
    is_published: isPublished,
    created_at: now,
    updated_at: now,
    deleted_at: null,
  };
}

export function initLocalDocumentState(
  initialData?: Partial<YcodeRuntimeData>,
  pageTitle?: string,
  options?: { includePasswordProtection?: boolean },
): LocalDocumentState {
  const now = new Date().toISOString();
  const homePageId = 'page_home';
  const title = initialData?.root?.title ?? pageTitle ?? 'Home';
  const draftLayersByPageId = new Map<string, LocalDraftPageLayers>();

  // Seed regular + existing pages when provided, otherwise create default Homepage
   
  const pages: Array<Record<string, any>> = Array.isArray(initialData?.pages) && initialData.pages.length > 0
    ? cloneJson(initialData.pages)
    : [
      {
        id: homePageId,
        name: title,
        slug: '',
        is_index: true,
        is_dynamic: false,
        error_page: null,
        is_published: false,
        is_publishable: true,
        page_folder_id: null,
        order: 0,
        depth: 0,
        settings: {},
        created_at: now,
        updated_at: now,
        deleted_at: null,
      },
    ];
   
  const folders: Array<Record<string, any>> = Array.isArray(initialData?.folders)
    ? cloneJson(initialData.folders)
    : [];
   
  const components: Array<Record<string, any>> = Array.isArray(initialData?.components)
    ? cloneJson(initialData.components)
    : [];
   
  const styles: Array<Record<string, any>> = Array.isArray(initialData?.styles)
    ? cloneJson(initialData.styles)
    : [];
   
  const colorVariables: Array<Record<string, any>> = Array.isArray(initialData?.colorVariables)
    ? cloneJson(initialData.colorVariables)
    : [];

  const homePage =
    pages.find((p) => p.error_page === null && p.is_index) ??
    pages.find((p) => p.error_page === null) ??
    pages[0];
  const activePageId = String(homePage?.id ?? homePageId);

  const initialHomeLayers =
    initialData?.layers && initialData.layers.length > 0
      ? cloneJson(initialData.layers)
      : createStarterPageLayers();

  for (const page of pages) {
    const pid = String(page.id);
    const providedLayers = initialData?.pageLayers?.[pid];
    const resolvedLayers = Array.isArray(providedLayers)
      ? providedLayers
      : pid === activePageId
        ? initialHomeLayers
        : createStarterPageLayers();
    draftLayersByPageId.set(
      pid,
      makeDraftRecord(
        pid,
        resolvedLayers,
        now,
        pid === activePageId ? (initialData?.generatedCss ?? '') : '',
      ),
    );
  }

  // Ensure default 404 and 500 error pages are always present (401 only when password-protection plugin is enabled)
  for (const errDef of DEFAULT_ERROR_PAGES) {
    if (errDef.code === 401 && !options?.includePasswordProtection) continue;
    if (pages.some((p) => p.error_page === errDef.code)) continue;
    const errId = `page_error_${errDef.code}`;
    let parsedErrLayers: Layer[];
    try {
      parsedErrLayers = JSON.parse(errDef.layers) as Layer[];
    } catch {
      parsedErrLayers = createStarterPageLayers();
    }
    pages.push({
      id: errId,
      name: errDef.name,
      slug: '',
      is_index: false,
      is_dynamic: false,
      error_page: errDef.code,
      is_published: false,
      is_publishable: true,
      page_folder_id: null,
      order: 0,
      depth: 0,
      settings: cloneJson(errDef.settings),
      created_at: now,
      updated_at: now,
      deleted_at: null,
    });
    draftLayersByPageId.set(errId, makeDraftRecord(errId, parsedErrLayers, now));
  }

  const state: LocalDocumentState = {
    activePageId,
    pages,
    folders,
    components,
    styles,
    colorVariables,
    draftLayersByPageId,
    publishedLayersByPageId: new Map(),
    root: cloneJson(initialData?.root ?? { props: {} }),
    settings: new Map(),
    aiChats: new Map(),
    dirty: false,
  };

  globalForSdk.__ycodeSdkLocalDocState = state;
  return state;
}

export function getLocalDocumentState(): LocalDocumentState {
  if (!globalForSdk.__ycodeSdkLocalDocState) {
    return initLocalDocumentState();
  }
  return globalForSdk.__ycodeSdkLocalDocState;
}

export function getLocalDocumentSnapshot(): YcodeRuntimeData {
  const state = getLocalDocumentState();
  const primaryDraft =
    state.draftLayersByPageId.get(state.activePageId) ??
    Array.from(state.draftLayersByPageId.values())[0];

  const pageLayers: Record<string, Layer[]> = {};
  for (const [pageId, draft] of state.draftLayersByPageId.entries()) {
    pageLayers[pageId] = cloneJson(draft.layers);
  }

  return {
    layers: cloneJson(primaryDraft?.layers ?? []),
    root: cloneJson(state.root),
    generatedCss: primaryDraft?.generated_css || undefined,
    pages: cloneJson(state.pages),
    folders: cloneJson(state.folders),
    pageLayers,
    components: cloneJson(state.components),
    styles: cloneJson(state.styles),
    colorVariables: cloneJson(state.colorVariables),
  };
}
 
export function upsertLocalDocumentComponent(component: Record<string, any>): void {
  const state = getLocalDocumentState();
  const idx = state.components.findIndex((c) => c.id === component.id);
  const nextComp = cloneJson(component);
  if (idx === -1) {
    state.components.push(nextComp);
  } else {
    state.components[idx] = nextComp;
  }
  state.dirty = true;
  getYcodeSdkConfig().onChange?.(getLocalDocumentSnapshot());
}

export function updateLocalDocumentLayers(
   
  layers: any[],
  options?: { pageId?: string; generatedCss?: string; notify?: boolean },
): void {
  const state = getLocalDocumentState();
  const targetPageId = options?.pageId ?? state.activePageId;
  const now = new Date().toISOString();
  const prev = state.draftLayersByPageId.get(targetPageId);

  state.draftLayersByPageId.set(
    targetPageId,
    makeDraftRecord(
      targetPageId,
      layers as Layer[],
      now,
      options?.generatedCss ?? prev?.generated_css ?? '',
      false,
    ),
  );

  const pageIdx = state.pages.findIndex((p) => p.id === targetPageId);
  if (pageIdx !== -1) {
    state.pages[pageIdx] = {
      ...state.pages[pageIdx],
      is_publishable: true,
      updated_at: now,
    };
  }

  state.dirty = true;
  if (options?.notify !== false) {
    getYcodeSdkConfig().onChange?.(getLocalDocumentSnapshot());
  }
}

export function isLocalDocumentDirty(): boolean {
  return Boolean(globalForSdk.__ycodeSdkLocalDocState?.dirty);
}

export function getYcodeSdkConfig(): YcodeSdkRuntimeConfig {
  return globalForSdk.__ycodeSdkRuntimeConfig ?? DEFAULT_CONFIG;
}

export function isYcodeSdkEmbedded(): boolean {
  return Boolean(globalForSdk.__ycodeSdkRuntimeConfig?.embedded);
}

export function configureYcodeSdk(options: {
  embedded?: boolean;
  mode?: YcodeSdkMode;
  singleDocument?: boolean;
  apiBasePath?: string;
  aiEndpoint?: string;
  studioBasePath?: string;
  previewBasePath?: string;
  previewUrl?: string;
  tenantId?: string;
  siteId?: string;
  headers?: Record<string, string>;
  plugins?: YcodeReactPlugin[];
  blocks?: InlineBlockConfig[];
  componentCategories?: YcodeRuntimeCategoryGroup[];
  overrides?: YcodeRuntimeOverrides;
  data?: Partial<YcodeRuntimeData>;
  onChange?: (data: YcodeRuntimeData) => void;
  onPublish?: (data: YcodeRuntimeData) => void | Promise<void>;
}): YcodeSdkRuntimeConfig {
  const plugins = options.plugins ?? [];
  const blocks: YcodeBlockDefinition[] = [];
  const blockRenderers: Record<string, React.ComponentType<YcodeBlockRenderProps>> = {};
  const enabledPlugins = new Set<string>();
  let discoveredAiEndpoint = options.aiEndpoint;

  for (const plugin of plugins) {
    enabledPlugins.add(plugin.id);
    for (const block of plugin.blocks ?? []) {
      blocks.push(block);
    }
    if (plugin.client?.blockRenderers) {
      Object.assign(blockRenderers, plugin.client.blockRenderers);
    }
    const pluginOptions = plugin.options as { endpoint?: string; host?: string } | undefined;
    const pluginClient = plugin.client as { aiEndpoint?: string } | undefined;
    if (!discoveredAiEndpoint) {
      discoveredAiEndpoint =
        pluginClient?.aiEndpoint ?? pluginOptions?.host ?? pluginOptions?.endpoint;
    }
  }

  for (const inlineBlock of options.blocks ?? []) {
    const { render, ...def } = inlineBlock;
    blocks.push(def);
    blockRenderers[inlineBlock.type] = render;
  }

  const mode: YcodeSdkMode = options.mode ?? 'remote';
  if (mode === 'local' && !globalForSdk.__ycodeSdkLocalDocState) {
    initLocalDocumentState(options.data, options.overrides?.headerTitle, {
      includePasswordProtection: enabledPlugins.has('password-protection'),
    });
  }

  const next: YcodeSdkRuntimeConfig = {
    embedded: options.embedded ?? true,
    mode,
    singleDocument: options.singleDocument ?? mode === 'local',
    apiBasePath: normalizeBase(options.apiBasePath ?? '/api/ycode', '/api/ycode'),
    aiEndpoint: discoveredAiEndpoint,
    studioBasePath: normalizeBase(options.studioBasePath ?? '/studio', '/studio'),
    previewBasePath: options.previewBasePath
      ? normalizeBase(options.previewBasePath, '')
      : undefined,
    previewUrl: options.previewUrl,
    tenantId: options.tenantId,
    siteId: options.siteId,
    headers: options.headers,
    plugins,
    blocks,
    blockRenderers,
    enabledPlugins,
    componentCategories: options.componentCategories ?? [],
    overrides: options.overrides,
    onChange: options.onChange,
    onPublish: options.onPublish,
  };

  globalForSdk.__ycodeSdkRuntimeConfig = next;
  return next;
}

export function resetYcodeSdkConfig(): void {
  globalForSdk.__ycodeSdkRuntimeConfig = {
    ...DEFAULT_CONFIG,
    enabledPlugins: new Set(),
    componentCategories: [],
  };
  globalForSdk.__ycodeSdkLocalDocState = null;
}

export function resolveYcodeApiUrl(inputUrl: string): string {
  const cfg = getYcodeSdkConfig();
  if (!cfg.embedded) return inputUrl;
  if (inputUrl === '/ycode/api' || inputUrl.startsWith('/ycode/api/')) {
    return `${cfg.apiBasePath}${inputUrl.slice('/ycode/api'.length)}`;
  }
  return inputUrl;
}

function jsonLocalResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  });
}

async function readRequestJson<T>(
  input: RequestInfo | URL,
  init?: RequestInit,
): Promise<T | null> {
  try {
    if (typeof init?.body === 'string') {
      return JSON.parse(init.body) as T;
    }
    if (input instanceof Request) {
      return (await input.clone().json()) as T;
    }
  } catch {
    return null;
  }
  return null;
}

async function handleLocalApiRequest(
  urlStr: string,
  input: RequestInfo | URL,
  init: RequestInit | undefined,
  cfg: YcodeSdkRuntimeConfig,
  originalFetch: typeof fetch,
): Promise<Response> {
  const parsed = new URL(urlStr, 'http://localhost');
  const relPath = parsed.pathname.slice('/ycode/api'.length) || '/';
  const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();
  const state = getLocalDocumentState();
  const now = new Date().toISOString();

  // AI routes forward cleanly to host stateless AI handler (if configured)
  if (relPath === '/settings/agent') {
    if (cfg.aiEndpoint && method === 'GET') {
      return originalFetch(cfg.aiEndpoint, { method: 'GET', headers: cfg.headers });
    }
    return jsonLocalResponse({
      data: {
        providers: [],
        activeProvider: null,
        activeModel: null,
        hasKey: Boolean(cfg.aiEndpoint),
      },
    });
  }

  if (relPath === '/ai/chat' && method === 'POST') {
    if (!cfg.aiEndpoint) {
      return jsonLocalResponse(
        { error: 'AI plugin is not configured. Pass createAiPlugin({ host: "/api/ycode-ai" }) to <Ycode plugins={[...]} />.' },
        400,
      );
    }
    const body = (await readRequestJson<Record<string, unknown>>(input, init)) ?? {};
    const targetPageId = String(body.pageId ?? state.activePageId);
    const targetDraft =
      state.draftLayersByPageId.get(targetPageId) ??
      state.draftLayersByPageId.get(state.activePageId);
    const enrichedBody = {
      ...body,
      pageId: targetPageId,
      layers: targetDraft?.layers ?? [],
      components: state.components,
      styles: state.styles,
      colorVariables: state.colorVariables,
      root: state.root,
    };
    const headers = new Headers(input instanceof Request ? input.headers : init?.headers);
    headers.set('Content-Type', 'application/json');
    if (cfg.headers) {
      for (const [k, v] of Object.entries(cfg.headers)) {
        if (!headers.has(k)) headers.set(k, v);
      }
    }
    return originalFetch(cfg.aiEndpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify(enrichedBody),
      signal: init?.signal ?? (input instanceof Request ? input.signal : undefined),
    });
  }

  if (relPath === '/ai/chats') {
    if (method === 'GET') {
      return jsonLocalResponse({ data: Array.from(state.aiChats.values()) });
    }
    if (method === 'POST') {
      const body = (await readRequestJson<Record<string, unknown>>(input, init)) ?? {};
      const id = String(body.id ?? `chat_${Date.now().toString(36)}`);
      const chat = { id, messages: [], created_at: now, updated_at: now, ...body };
      state.aiChats.set(id, chat);
      return jsonLocalResponse({ data: chat }, 201);
    }
  }

  if (relPath.startsWith('/ai/chats/')) {
    const id = decodeURIComponent(relPath.slice('/ai/chats/'.length));
    if (method === 'GET') {
      const chat = state.aiChats.get(id);
      return chat ? jsonLocalResponse({ data: chat }) : jsonLocalResponse({ error: 'Not found' }, 404);
    }
    if (method === 'PUT' || method === 'PATCH') {
      const body = (await readRequestJson<Record<string, unknown>>(input, init)) ?? {};
      const prev = state.aiChats.get(id) ?? { id, created_at: now };
      const next = { ...prev, ...body, updated_at: now };
      state.aiChats.set(id, next);
      return jsonLocalResponse({ data: next });
    }
    if (method === 'DELETE') {
      state.aiChats.delete(id);
      return jsonLocalResponse({ data: { success: true } });
    }
  }

  // Editor hydration & setup checks
  if (relPath === '/setup/status') {
    return jsonLocalResponse({
      is_configured: true,
      data: { is_configured: true, isComplete: true, currentStep: 'complete' },
    });
  }
  if (relPath === '/updates/check') {
    return jsonLocalResponse({ available: false, data: { available: false } });
  }
  if (relPath === '/supabase/config') {
    return jsonLocalResponse({ data: null }, 404);
  }
  if (relPath === '/editor/init') {
    return jsonLocalResponse({
      data: {
        pages: state.pages,
        drafts: Array.from(state.draftLayersByPageId.values()),
        folders: state.folders,
        components: state.components,
        styles: state.styles,
        colorVariables: state.colorVariables,
        settings: Array.from(state.settings.entries()).map(([key, value]) => ({ id: key, key, value })),
        collections: [],
        locales: [],
        assets: [],
        assetFolders: [],
        fonts: [],
      },
    });
  }

  // Components CRUD (local mode)
  if (relPath === '/components') {
    if (method === 'GET') {
      return jsonLocalResponse({ data: state.components, components: state.components });
    }
    if (method === 'POST') {
      const body = (await readRequestJson<Record<string, unknown>>(input, init)) ?? {};
      const id = String(body.id ?? makeLocalId('cmp'));
      const comp = {
        id,
        name: String(body.name ?? 'Component'),
        layers: Array.isArray(body.layers) ? body.layers : [],
        variants: Array.isArray(body.variants) ? body.variants : [],
        is_published: false,
        created_at: now,
        updated_at: now,
        deleted_at: null,
        ...body,
      };
      state.components.push(comp);
      state.dirty = true;
      cfg.onChange?.(getLocalDocumentSnapshot());
      return jsonLocalResponse({ data: comp, component: comp }, 201);
    }
  }
  if (relPath.startsWith('/components/')) {
    const compId = decodeURIComponent(relPath.slice('/components/'.length));
    const idx = state.components.findIndex((c) => c.id === compId);
    if (method === 'GET') {
      return idx !== -1
        ? jsonLocalResponse({ data: state.components[idx], component: state.components[idx] })
        : jsonLocalResponse({ error: 'Component not found' }, 404);
    }
    if (method === 'PUT' || method === 'PATCH') {
      const patch = (await readRequestJson<Record<string, unknown>>(input, init)) ?? {};
      const nextComp = { ...(idx !== -1 ? state.components[idx] : { id: compId, created_at: now }), ...patch, updated_at: now };
      if (idx === -1) state.components.push(nextComp);
      else state.components[idx] = nextComp;
      state.dirty = true;
      cfg.onChange?.(getLocalDocumentSnapshot());
      return jsonLocalResponse({ data: nextComp, component: nextComp });
    }
    if (method === 'DELETE' && idx !== -1) {
      state.components.splice(idx, 1);
      state.dirty = true;
      cfg.onChange?.(getLocalDocumentSnapshot());
      return jsonLocalResponse({ data: null });
    }
  }

  // Layer Styles & Color Variables CRUD (local mode)
  if (relPath === '/layer-styles') {
    if (method === 'GET') return jsonLocalResponse({ data: state.styles });
    if (method === 'POST') {
      const body = (await readRequestJson<Record<string, unknown>>(input, init)) ?? {};
      const created = { id: makeLocalId('sty'), created_at: now, updated_at: now, deleted_at: null, ...body };
      state.styles.push(created);
      state.dirty = true;
      cfg.onChange?.(getLocalDocumentSnapshot());
      return jsonLocalResponse({ data: created }, 201);
    }
  }
  if (relPath.startsWith('/layer-styles/')) {
    const id = decodeURIComponent(relPath.slice('/layer-styles/'.length));
    const idx = state.styles.findIndex((s) => s.id === id);
    if ((method === 'PUT' || method === 'PATCH') && idx !== -1) {
      const patch = (await readRequestJson<Record<string, unknown>>(input, init)) ?? {};
      state.styles[idx] = { ...state.styles[idx], ...patch, updated_at: now };
      return jsonLocalResponse({ data: state.styles[idx] });
    }
    if (method === 'DELETE' && idx !== -1) {
      state.styles.splice(idx, 1);
      return jsonLocalResponse({ data: null });
    }
  }
  if (relPath === '/color-variables') {
    if (method === 'GET') return jsonLocalResponse({ data: state.colorVariables });
    if (method === 'POST' || method === 'PUT') {
      const body = (await readRequestJson<Record<string, unknown>>(input, init)) ?? {};
      const id = String(body.id ?? makeLocalId('clr'));
      const idx = state.colorVariables.findIndex((c) => c.id === id);
      const item = { id, created_at: now, updated_at: now, ...body };
      if (idx === -1) state.colorVariables.push(item);
      else state.colorVariables[idx] = item;
      state.dirty = true;
      cfg.onChange?.(getLocalDocumentSnapshot());
      return jsonLocalResponse({ data: item });
    }
  }

  // Folders CRUD (tree organization)
  if (relPath === '/folders') {
    if (method === 'GET') {
      return jsonLocalResponse({ data: state.folders });
    }
    if (method === 'POST') {
      const body = (await readRequestJson<Record<string, unknown>>(input, init)) ?? {};
      const created = {
        id: makeLocalId('fld'),
        page_folder_id: null,
        order: state.folders.length,
        depth: 0,
        settings: {},
        is_published: false,
        created_at: now,
        updated_at: now,
        deleted_at: null,
        ...body,
      };
      state.folders.push(created);
      state.dirty = true;
      cfg.onChange?.(getLocalDocumentSnapshot());
      return jsonLocalResponse({ data: created }, 201);
    }
  }

  if (relPath.startsWith('/folders/')) {
    const suffix = relPath.slice('/folders/'.length);
    if (suffix.endsWith('/duplicate') && method === 'POST') {
      const folderId = decodeURIComponent(suffix.slice(0, -'/duplicate'.length));
      const orig = state.folders.find((f) => f.id === folderId);
      if (!orig) return jsonLocalResponse({ error: 'Folder not found' }, 404);
      const idMap = new Map<string, string>();
      const copyTree = (srcId: string, parentId: string | null) => {
        const src = state.folders.find((f) => f.id === srcId);
        if (!src) return;
        const newId = makeLocalId('fld');
        idMap.set(srcId, newId);
        state.folders.push({
          ...cloneJson(src),
          id: newId,
          name: srcId === folderId ? `${src.name} Copy` : src.name,
          slug: srcId === folderId ? `${src.slug}-copy-${Date.now().toString(36)}` : src.slug,
          page_folder_id: parentId,
          is_published: false,
          created_at: now,
          updated_at: now,
        });
        for (const p of state.pages.filter((pg) => pg.page_folder_id === srcId)) {
          const newPid = makeLocalId('page');
          const origDraft = state.draftLayersByPageId.get(String(p.id));
          state.pages.push({
            ...cloneJson(p),
            id: newPid,
            page_folder_id: newId,
            is_published: false,
            is_publishable: true,
            created_at: now,
            updated_at: now,
          });
          state.draftLayersByPageId.set(
            newPid,
            makeDraftRecord(newPid, origDraft?.layers ?? createStarterPageLayers(), now),
          );
        }
        for (const child of state.folders.filter((f) => f.page_folder_id === srcId)) {
          copyTree(String(child.id), newId);
        }
      };
      copyTree(folderId, (orig.page_folder_id as string | null) ?? null);
      state.dirty = true;
      cfg.onChange?.(getLocalDocumentSnapshot());
      const created = state.folders.find((f) => f.id === idMap.get(folderId));
      return jsonLocalResponse({ data: created }, 201);
    }

    const folderId = decodeURIComponent(suffix);
    const folderIdx = state.folders.findIndex((f) => f.id === folderId);
    if (folderIdx === -1) {
      return jsonLocalResponse({ error: 'Folder not found' }, 404);
    }
    if (method === 'PUT' || method === 'PATCH') {
      const patch = (await readRequestJson<Record<string, unknown>>(input, init)) ?? {};
      state.folders[folderIdx] = { ...state.folders[folderIdx], ...patch, updated_at: now };
      state.dirty = true;
      cfg.onChange?.(getLocalDocumentSnapshot());
      return jsonLocalResponse({ data: state.folders[folderIdx] });
    }
    if (method === 'DELETE') {
      const removedFolders = new Set<string>([folderId]);
      let grew = true;
      while (grew) {
        grew = false;
        for (const f of state.folders) {
          if (f.page_folder_id && removedFolders.has(String(f.page_folder_id)) && !removedFolders.has(String(f.id))) {
            removedFolders.add(String(f.id));
            grew = true;
          }
        }
      }
      state.folders = state.folders.filter((f) => !removedFolders.has(String(f.id)));
      state.pages = state.pages.filter((p) => {
        if (p.page_folder_id && removedFolders.has(String(p.page_folder_id))) {
          state.draftLayersByPageId.delete(String(p.id));
          state.publishedLayersByPageId.delete(String(p.id));
          return false;
        }
        return true;
      });
      state.dirty = true;
      cfg.onChange?.(getLocalDocumentSnapshot());
      return jsonLocalResponse({ data: null });
    }
  }

  // Pages & Layers CRUD
  if (relPath === '/pages') {
    if (method === 'GET') {
      const publishedOnly = parsed.searchParams.get('is_published') === 'true';
      const pages = publishedOnly ? state.pages.filter((p) => p.is_published) : state.pages;
      return jsonLocalResponse({ pages, data: pages });
    }
    if (method === 'POST') {
      const body = (await readRequestJson<Record<string, unknown>>(input, init)) ?? {};
      const id = makeLocalId('page');
      const created = {
        id,
        name: String(body.name ?? 'New Page'),
        slug: String(body.slug ?? `page-${Date.now().toString(36)}`),
        page_folder_id: body.page_folder_id ?? null,
        order: typeof body.order === 'number' ? body.order : state.pages.length,
        depth: typeof body.depth === 'number' ? body.depth : 0,
        is_index: Boolean(body.is_index),
        is_dynamic: false,
        error_page: body.error_page ?? null,
        is_published: false,
        is_publishable: true,
        settings: (body.settings as Record<string, unknown>) ?? {},
        created_at: now,
        updated_at: now,
        deleted_at: null,
      };
      const layers = Array.isArray(body.layers) ? (body.layers as Layer[]) : createStarterPageLayers();
      const draft = makeDraftRecord(id, layers, now);
      state.pages.push(created);
      state.draftLayersByPageId.set(id, draft);
      state.dirty = true;
      cfg.onChange?.(getLocalDocumentSnapshot());
      return jsonLocalResponse({ page: created, pageLayers: draft, data: created }, 201);
    }
  }
  if (relPath === '/pages/drafts') {
    return jsonLocalResponse({ data: Array.from(state.draftLayersByPageId.values()) });
  }
  if (relPath === '/pages/unpublished') {
    return jsonLocalResponse({ data: state.pages.filter((p) => !p.is_published) });
  }
  if (relPath.startsWith('/pages/')) {
    const suffix = relPath.slice('/pages/'.length);
    if (suffix.endsWith('/layers')) {
      const pageId = decodeURIComponent(suffix.slice(0, -'/layers'.length));
      if (method === 'PUT') {
        const body = await readRequestJson<{ layers?: Layer[] }>(input, init);
        if (Array.isArray(body?.layers)) {
          updateLocalDocumentLayers(body.layers, { pageId });
        }
        const draft = state.draftLayersByPageId.get(pageId) ?? makeDraftRecord(pageId, [], now);
        return jsonLocalResponse({ pageLayers: draft, data: draft });
      }
      const draft = state.draftLayersByPageId.get(pageId) ?? makeDraftRecord(pageId, [], now);
      return jsonLocalResponse({ pageLayers: draft, data: draft });
    }
    if (suffix.endsWith('/duplicate') && method === 'POST') {
      const pageId = decodeURIComponent(suffix.slice(0, -'/duplicate'.length));
      const orig = state.pages.find((p) => p.id === pageId);
      if (!orig) return jsonLocalResponse({ error: 'Page not found' }, 404);
      const newId = makeLocalId('page');
      const copy = {
        ...cloneJson(orig),
        id: newId,
        name: `${orig.name} Copy`,
        slug: `${orig.slug || 'home'}-copy-${Date.now().toString(36)}`,
        is_index: false,
        is_published: false,
        is_publishable: true,
        created_at: now,
        updated_at: now,
      };
      const origDraft = state.draftLayersByPageId.get(pageId);
      const copyDraft = makeDraftRecord(newId, origDraft?.layers ?? createStarterPageLayers(), now);
      state.pages.push(copy);
      state.draftLayersByPageId.set(newId, copyDraft);
      state.dirty = true;
      cfg.onChange?.(getLocalDocumentSnapshot());
      return jsonLocalResponse({ page: copy, data: copy }, 201);
    }
    if (suffix.endsWith('/status') && method === 'POST') {
      const pageId = decodeURIComponent(suffix.slice(0, -'/status'.length));
      const body = (await readRequestJson<{ action?: string }>(input, init)) ?? {};
      const pageIdx = state.pages.findIndex((p) => p.id === pageId);
      if (pageIdx === -1) return jsonLocalResponse({ error: 'Page not found' }, 404);
      const action = body.action;
      state.pages[pageIdx] = {
        ...state.pages[pageIdx],
        is_published: action === 'publish' ? true : action === 'draft' ? false : state.pages[pageIdx].is_published,
        is_publishable: action !== 'draft',
        updated_at: now,
      };
      state.dirty = true;
      cfg.onChange?.(getLocalDocumentSnapshot());
      return jsonLocalResponse({ data: state.pages[pageIdx] });
    }

    const pageId = decodeURIComponent(suffix);
    const pageIdx = state.pages.findIndex((p) => p.id === pageId);
    if (pageIdx === -1) {
      return jsonLocalResponse({ error: 'Page not found' }, 404);
    }
    if (method === 'PATCH' || method === 'PUT') {
      const patch = (await readRequestJson<Record<string, unknown>>(input, init)) ?? {};
      state.pages[pageIdx] = { ...state.pages[pageIdx], ...patch, updated_at: now };
      state.dirty = true;
      cfg.onChange?.(getLocalDocumentSnapshot());
      return jsonLocalResponse({ page: state.pages[pageIdx], data: state.pages[pageIdx] });
    }
    if (method === 'DELETE') {
      state.pages.splice(pageIdx, 1);
      state.draftLayersByPageId.delete(pageId);
      state.publishedLayersByPageId.delete(pageId);
      state.dirty = true;
      cfg.onChange?.(getLocalDocumentSnapshot());
      return jsonLocalResponse({ deleted: true, data: null });
    }
    return jsonLocalResponse({ page: state.pages[pageIdx], data: state.pages[pageIdx] });
  }

  if (relPath === '/layers') {
    const pageId = parsed.searchParams.get('page_id') ?? state.activePageId;
    if (method === 'PUT') {
      const body = await readRequestJson<{ layers?: Layer[] }>(input, init);
      if (Array.isArray(body?.layers)) {
        updateLocalDocumentLayers(body.layers, { pageId });
      }
      const draft = state.draftLayersByPageId.get(pageId) ?? makeDraftRecord(pageId, [], now);
      return jsonLocalResponse({ pageLayers: draft, data: draft });
    }
    const published = parsed.searchParams.get('is_published') === 'true';
    const target =
      (published ? state.publishedLayersByPageId.get(pageId) : undefined) ??
      state.draftLayersByPageId.get(pageId) ??
      makeDraftRecord(pageId, [], now);
    return jsonLocalResponse({ pageLayers: target, data: target });
  }

  if (relPath === '/css/generate-pages') {
    return jsonLocalResponse({ data: { generated: state.pages.length } });
  }

  if (relPath === '/publish/preview') {
    const pendingPages = state.pages.filter((p) => p.is_publishable);
    return jsonLocalResponse({
      data: {
        pages: pendingPages.length,
        collections: 0,
        collectionItems: 0,
        components: 0,
        layerStyles: 0,
        assets: 0,
        translations: 0,
        globalVariables: 0,
        changes: {
          pages: pendingPages.map((p) => ({
            id: String(p.id),
            name: String(p.name ?? 'Page'),
            status: p.is_published ? 'modified' : 'new',
          })),
          components: [],
        },
        total: pendingPages.length,
      },
    });
  }

  if (relPath === '/publish' && method === 'POST') {
    let publishedCount = 0;
    state.pages = state.pages.map((p) => {
      if (!p.is_publishable) return p;
      publishedCount += 1;
      const pid = String(p.id);
      const draft = state.draftLayersByPageId.get(pid);
      if (draft) {
        state.publishedLayersByPageId.set(
          pid,
          cloneJson({ ...draft, is_published: true, updated_at: now }),
        );
      }
      return { ...p, is_published: true, is_publishable: false, updated_at: now };
    });
    state.dirty = false;
    await cfg.onPublish?.(getLocalDocumentSnapshot());
    return jsonLocalResponse({
      data: {
        changes: {
          folders: state.folders.length,
          pages: publishedCount,
          collectionItems: 0,
          components: 0,
          layerStyles: 0,
          locales: 0,
          translations: 0,
          globalVariables: 0,
          css: true,
        },
        published_at_setting: {
          id: 'published_at',
          key: 'published_at',
          value: now,
          created_at: now,
          updated_at: now,
        },
      },
    });
  }

  // Fonts & Settings & Versions
  if (relPath === '/fonts/google') {
    return jsonLocalResponse({ data: LOCAL_GOOGLE_FONTS });
  }
  if (relPath === '/versions' && method === 'POST') {
    return jsonLocalResponse({ data: { id: `ver_${Date.now().toString(36)}` } }, 201);
  }
  if (relPath === '/settings') {
    const entries = Array.from(state.settings.entries()).map(([key, value]) => ({ id: key, key, value }));
    return jsonLocalResponse({ data: entries });
  }
  if (relPath === '/settings/batch' || relPath === '/cache/clear-all') {
    return jsonLocalResponse({ data: { success: true, count: 0 } });
  }
  if (relPath.startsWith('/settings/')) {
    const key = decodeURIComponent(relPath.slice('/settings/'.length));
    if (method === 'PUT') {
      const body = await readRequestJson<{ value?: unknown }>(input, init);
      state.settings.set(key, body?.value ?? null);
      return jsonLocalResponse({ data: { key, value: body?.value ?? null } });
    }
    const val = state.settings.get(key);
    return val === undefined
      ? jsonLocalResponse({ error: 'Setting not found' }, 404)
      : jsonLocalResponse({ data: val });
  }

  // Empty defaults for all optional subsystems (CMS, Collections, Translations, Folders, Assets, Layouts, Components, Styles)
  return jsonLocalResponse({ data: [] });
}

/**
 * Redirects standalone `/ycode/api/*` browser fetches from Ycode's stores and
 * `lib/api.ts` to the configured host `apiBasePath` (remote mode) or handles
 * them cleanly in-memory (local Puck-style mode).
 */
export function installYcodeFetchInterceptor(): () => void {
  if (typeof window === 'undefined') return () => {};
  if (globalForSdk.__ycodeSdkRestoreFetch) {
    return globalForSdk.__ycodeSdkRestoreFetch;
  }
  const originalFetch = window.fetch.bind(window);

  window.fetch = (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const cfg = getYcodeSdkConfig();
    if (!cfg.embedded) {
      return originalFetch(input, init);
    }

    let urlStr: string | null = null;
    if (typeof input === 'string') {
      urlStr = input;
    } else if (input instanceof URL) {
      urlStr = input.pathname + input.search;
    } else if (input instanceof Request) {
      try {
        const parsed = new URL(input.url, window.location.origin);
        if (parsed.origin === window.location.origin) {
          urlStr = parsed.pathname + parsed.search;
        }
      } catch {
        urlStr = null;
      }
    }

    if (urlStr && (urlStr === '/ycode/api' || urlStr.startsWith('/ycode/api/'))) {
      if (cfg.mode === 'local') {
        return handleLocalApiRequest(urlStr, input, init, cfg, originalFetch);
      }

      const rewritten = resolveYcodeApiUrl(urlStr);
      const headers = new Headers(
        input instanceof Request ? input.headers : init?.headers,
      );
      if (cfg.tenantId && !headers.has('x-ycode-tenant-id')) {
        headers.set('x-ycode-tenant-id', cfg.tenantId);
      }
      if (cfg.siteId && !headers.has('x-ycode-site-id')) {
        headers.set('x-ycode-site-id', cfg.siteId);
      }
      if (cfg.headers) {
        for (const [k, v] of Object.entries(cfg.headers)) {
          if (!headers.has(k)) headers.set(k, v);
        }
      }

      if (input instanceof Request) {
        return originalFetch(new Request(rewritten, input), { ...init, headers });
      }
      return originalFetch(rewritten, { ...init, headers });
    }

    return originalFetch(input, init);
  };

  const restore = () => {
    window.fetch = originalFetch;
    if (globalForSdk.__ycodeSdkRestoreFetch === restore) {
      globalForSdk.__ycodeSdkRestoreFetch = null;
    }
  };
  globalForSdk.__ycodeSdkRestoreFetch = restore;
  return restore;
}

/** Idempotently installs the fetch interceptor in the browser */
export function ensureYcodeFetchInterceptor(): void {
  if (typeof window === 'undefined') return;
  if (!globalForSdk.__ycodeSdkRestoreFetch) {
    installYcodeFetchInterceptor();
  }
}

/**
 * Acquires a ref-counted embedded studio session, cancelling any pending teardown
 * so React 19 Strict Mode double-mounts never drop `embedded: true` or the fetch patch.
 */
export function acquireYcodeSdkSession(
  options: Parameters<typeof configureYcodeSdk>[0],
): YcodeSdkRuntimeConfig {
  if (globalForSdk.__ycodeSdkTeardownTimer) {
    clearTimeout(globalForSdk.__ycodeSdkTeardownTimer);
    globalForSdk.__ycodeSdkTeardownTimer = null;
  }
  const cfg = configureYcodeSdk({ embedded: true, ...options });
  ensureYcodeFetchInterceptor();
  globalForSdk.__ycodeSdkSessionCount = (globalForSdk.__ycodeSdkSessionCount ?? 0) + 1;
  return cfg;
}

/**
 * Releases an embedded studio session, deferring global cleanup by one macrotask
 * so an immediate Strict Mode remount cancels the teardown cleanly.
 */
export function releaseYcodeSdkSession(): void {
  const nextCount = Math.max(0, (globalForSdk.__ycodeSdkSessionCount ?? 1) - 1);
  globalForSdk.__ycodeSdkSessionCount = nextCount;
  if (nextCount > 0) return;

  if (globalForSdk.__ycodeSdkTeardownTimer) {
    clearTimeout(globalForSdk.__ycodeSdkTeardownTimer);
  }
  globalForSdk.__ycodeSdkTeardownTimer = setTimeout(() => {
    globalForSdk.__ycodeSdkTeardownTimer = null;
    if ((globalForSdk.__ycodeSdkSessionCount ?? 0) === 0) {
      globalForSdk.__ycodeSdkRestoreFetch?.();
      resetYcodeSdkConfig();
    }
  }, 0);
}

/** Build a YcodeBuilderApi-compatible facade for plugin toolbar/inspector slots */
export function createStudioPluginApi(deps: {
  getPages: () => any[];
  getActivePage: () => any | null;
  getActiveLayers: () => any[];
  getSelectedLayer: () => any | null;
  setActivePage: (pageId: string) => void;
  selectLayer: (layerId: string | null) => void;
  setBreakpoint: (bp: 'desktop' | 'tablet' | 'mobile') => void;
  addBlock: (blockType: string, props?: Record<string, unknown>, parentId?: string | null) => any;
  addLayer: (name: string, parentId?: string | null, overrides?: Record<string, unknown>) => any;
  updateLayer: (layerId: string, patch: Record<string, unknown>) => void;
  removeLayer: (layerId: string) => void;
  replaceActivePageLayers: (layers: any[]) => void;
  saveActivePage: () => Promise<void>;
  publishActivePage: () => Promise<void>;
}): YcodeBuilderApi {
  return {
    getPages: deps.getPages,
    getActivePage: deps.getActivePage,
    getActiveLayers: deps.getActiveLayers,
    getSelectedLayer: deps.getSelectedLayer,
    setActivePage: deps.setActivePage,
    selectLayer: deps.selectLayer,
    setBreakpoint: deps.setBreakpoint,
    setLeftTab: () => {},
    setRightTab: () => {},
    addLayer: deps.addLayer as YcodeBuilderApi['addLayer'],
    addBlock: deps.addBlock as YcodeBuilderApi['addBlock'],
    updateLayer: deps.updateLayer,
    updateLayerText: () => {},
    removeLayer: deps.removeLayer,
    replaceActivePageLayers: deps.replaceActivePageLayers,
    applyExternalPageChange: (_pageId, layers) => deps.replaceActivePageLayers(layers),
    undo: () => {},
    redo: () => {},
    undoLastAiTurn: () => {},
    saveActivePage: deps.saveActivePage,
    publishActivePage: deps.publishActivePage,
    exportProjectData: () => ({
      pages: deps.getPages(),
      pageLayers: {},
      components: [],
      layerStyles: [],
      colorVariables: [],
      settings: {},
    }),
  };
}
