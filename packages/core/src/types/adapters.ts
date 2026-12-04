import type {
  ColorVariable,
  Component,
  Layer,
  LayerStyle,
  Page,
  PageLayers,
  PageSettings,
  YcodeProjectData,
} from './schema';

export interface YcodeUser {
  id: string;
  email?: string;
  name?: string;
  role?: string;
  metadata?: Record<string, unknown>;
}

/**
 * Multi-tenant & per-request context passed to every adapter and plugin handler.
 * Single-site host apps can ignore `tenantId` / `siteId` (defaults apply).
 */
export interface YcodeRequestContext {
  tenantId?: string;
  siteId?: string;
  user?: YcodeUser | null;
  headers?: Headers;
  signal?: AbortSignal;
}

export interface CreatePageInput {
  name: string;
  slug: string;
  page_folder_id?: string | null;
  order?: number;
  depth?: number;
  is_index?: boolean;
  is_publishable?: boolean;
  error_page?: number | null;
  settings?: PageSettings;
  layers?: Layer[];
}

export interface UpdatePageInput {
  name?: string;
  slug?: string;
  page_folder_id?: string | null;
  depth?: number;
  is_index?: boolean;
  is_publishable?: boolean;
  error_page?: number | null;
  settings?: PageSettings;
  order?: number;
}

export interface DataAdapter {
  // Pages
  listPages(ctx?: YcodeRequestContext): Promise<Page[]>;
  getPage(id: string, ctx?: YcodeRequestContext): Promise<Page | null>;
  getPageBySlug(slug: string, ctx?: YcodeRequestContext): Promise<Page | null>;
  createPage(input: CreatePageInput, ctx?: YcodeRequestContext): Promise<Page>;
  updatePage(id: string, patch: UpdatePageInput, ctx?: YcodeRequestContext): Promise<Page>;
  deletePage(id: string, ctx?: YcodeRequestContext): Promise<void>;

  // Page Layers (draft + published)
  getPageLayers(
    pageId: string,
    opts?: { published?: boolean },
    ctx?: YcodeRequestContext,
  ): Promise<PageLayers | null>;
  savePageLayers(
    pageId: string,
    layers: Layer[],
    opts?: { generatedCss?: string; published?: boolean },
    ctx?: YcodeRequestContext,
  ): Promise<PageLayers>;
  publishPage(
    pageId: string,
    opts?: { generatedCss?: string },
    ctx?: YcodeRequestContext,
  ): Promise<{ page: Page; pageLayers: PageLayers }>;

  // Components
  listComponents(ctx?: YcodeRequestContext): Promise<Component[]>;
  getComponent(id: string, ctx?: YcodeRequestContext): Promise<Component | null>;
  saveComponent(component: Component, ctx?: YcodeRequestContext): Promise<Component>;
  deleteComponent(id: string, ctx?: YcodeRequestContext): Promise<void>;

  // Layer Styles
  listStyles(ctx?: YcodeRequestContext): Promise<LayerStyle[]>;
  saveStyle(style: LayerStyle, ctx?: YcodeRequestContext): Promise<LayerStyle>;
  deleteStyle(id: string, ctx?: YcodeRequestContext): Promise<void>;

  // Color Variables
  listColorVariables(ctx?: YcodeRequestContext): Promise<ColorVariable[]>;
  saveColorVariable(variable: ColorVariable, ctx?: YcodeRequestContext): Promise<ColorVariable>;

  // Settings & Plugin State
  getSetting<T = unknown>(key: string, ctx?: YcodeRequestContext): Promise<T | null>;
  setSetting<T = unknown>(key: string, value: T, ctx?: YcodeRequestContext): Promise<void>;
  getPluginState<T = unknown>(pluginId: string, key: string, ctx?: YcodeRequestContext): Promise<T | null>;
  setPluginState<T = unknown>(pluginId: string, key: string, value: T, ctx?: YcodeRequestContext): Promise<void>;

  // Optional portable snapshot helpers
  exportProjectData?(ctx?: YcodeRequestContext): Promise<YcodeProjectData>;
  importProjectData?(data: YcodeProjectData, ctx?: YcodeRequestContext): Promise<void>;
}

export interface AssetUploadOptions {
  filename: string;
  mimeType: string;
  folder?: string;
}

export interface StoredAssetResult {
  key: string;
  url: string;
  size: number;
  mimeType: string;
}

export interface AssetStorageAdapter {
  upload(
    file: Uint8Array | ArrayBuffer,
    options: AssetUploadOptions,
    ctx?: YcodeRequestContext,
  ): Promise<StoredAssetResult>;
  delete(key: string, ctx?: YcodeRequestContext): Promise<void>;
  getPublicUrl(key: string, ctx?: YcodeRequestContext): string;
}

export type YcodeAuthAction = 'read' | 'write' | 'publish' | 'admin';

export interface AuthAdapter {
  resolveUser(request: Request, ctx: YcodeRequestContext): Promise<YcodeUser | null>;
  canAccess(
    user: YcodeUser | null,
    action: YcodeAuthAction,
    resource: string,
    ctx: YcodeRequestContext,
  ): Promise<boolean> | boolean;
}

export interface RealtimeAdapter {
  publish(channel: string, event: unknown, ctx?: YcodeRequestContext): Promise<void>;
  subscribe(channel: string, handler: (event: unknown) => void): () => void;
}
