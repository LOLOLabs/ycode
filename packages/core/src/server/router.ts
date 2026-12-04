import { generateId } from '../engine/layer-tree';
import { PluginRegistry } from '../plugins/registry';
import type {
  AssetStorageAdapter,
  AuthAdapter,
  CreatePageInput,
  DataAdapter,
  RealtimeAdapter,
  UpdatePageInput,
  YcodeAuthAction,
  YcodeRequestContext,
} from '../types/adapters';
import type {
  YcodeHttpMethod,
  YcodePlugin,
  YcodePluginServerContext,
  YcodeRouteRequest,
  YcodeServerRef,
} from '../types/plugin';
import type { ColorVariable, Component, Layer, LayerStyle, PageLayers } from '../types/schema';

export interface YcodeServerConfig {
  dataAdapter: DataAdapter;
  authAdapter?: AuthAdapter;
  storageAdapter?: AssetStorageAdapter;
  realtimeAdapter?: RealtimeAdapter;
  plugins?: YcodePlugin[];
  /** Base path where the router is mounted (e.g. '/api/ycode') */
  basePath?: string;
  /** Resolve multi-tenant & auth context from an incoming Request */
  resolveContext?: (req: Request) => Promise<YcodeRequestContext> | YcodeRequestContext;
  /** Optional server-side CSS compiler (provided automatically by `@lololabs/ycode-next`) */
  compileCss?: (layers: Layer[]) => Promise<string> | string;
}

export interface YcodeServerInstance extends YcodeServerRef {
  readonly registry: PluginRegistry;
  readonly authAdapter?: AuthAdapter;
  readonly realtimeAdapter?: RealtimeAdapter;
  handleRequest(request: Request): Promise<Response>;
  createPluginContext(pluginId: string, requestContext: YcodeRequestContext): YcodePluginServerContext;
  resolveRequestContext(request: Request): Promise<YcodeRequestContext>;
}

interface CompiledRoute {
  method: YcodeHttpMethod;
  pattern: string;
  segments: string[];
  public?: boolean;
  action: YcodeAuthAction;
  resource: string;
  pluginId: string;
  handler: (req: YcodeRouteRequest) => Promise<Response> | Response;
}

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  });
}

function normalizeBasePath(basePath?: string): string {
  if (!basePath || basePath === '/') return '';
  return `/${basePath.replace(/^\/+|\/+$/g, '')}`;
}

function splitPath(pathname: string): string[] {
  return pathname.split('/').filter(Boolean);
}

function matchSegments(
  patternSegments: string[],
  actualSegments: string[],
): Record<string, string> | null {
  if (patternSegments.length !== actualSegments.length) return null;
  const params: Record<string, string> = {};
  for (let i = 0; i < patternSegments.length; i++) {
    const p = patternSegments[i];
    const a = actualSegments[i];
    if (p.startsWith(':')) {
      params[p.slice(1)] = decodeURIComponent(a);
    } else if (p !== a) {
      return null;
    }
  }
  return params;
}

function stripBasePath(pathname: string, basePath: string): string {
  if (!basePath) return pathname || '/';
  if (pathname === basePath) return '/';
  if (pathname.startsWith(`${basePath}/`)) {
    return pathname.slice(basePath.length) || '/';
  }
  return pathname || '/';
}

export function createYcodeServer(config: YcodeServerConfig): YcodeServerInstance {
  const basePath = normalizeBasePath(config.basePath ?? '/api/ycode');
  const registry = new PluginRegistry(config.plugins ?? []);
  const routes: CompiledRoute[] = [];

  const createPluginContext = (
    pluginId: string,
    requestContext: YcodeRequestContext,
  ): YcodePluginServerContext => ({
    server,
    dataAdapter: config.dataAdapter,
    storageAdapter: config.storageAdapter,
    requestContext,
    pluginId,
  });

  const addRoute = (
    method: YcodeHttpMethod,
    pattern: string,
    handler: CompiledRoute['handler'],
    opts: { public?: boolean; action?: YcodeAuthAction; resource?: string; pluginId?: string } = {},
  ) => {
    const normalized = pattern.startsWith('/') ? pattern : `/${pattern}`;
    routes.push({
      method,
      pattern: normalized,
      segments: splitPath(normalized),
      public: opts.public,
      action: opts.action ?? (method === 'GET' ? 'read' : 'write'),
      resource: opts.resource ?? normalized,
      pluginId: opts.pluginId ?? 'core',
      handler,
    });
  };

  // Setup & status endpoints for real Ycode builder compatibility
  addRoute('GET', '/health', async ({ context }) => {
    return jsonResponse({
      ok: true,
      plugins: registry.getPlugins().map((p) => p.id),
      tenantId: context.requestContext.tenantId ?? null,
      siteId: context.requestContext.siteId ?? null,
    });
  }, { public: true });

  addRoute('GET', '/setup/status', async () => {
    return jsonResponse({
      is_configured: true,
      data: { is_configured: true, isComplete: true, currentStep: 'complete' },
    });
  }, { public: true });

  addRoute('POST', '/setup/migrate', async () => {
    return jsonResponse({ data: { migrated: true } });
  }, { public: true });

  addRoute('GET', '/supabase/config', async () => {
    return jsonResponse({ data: null }, 404);
  }, { public: true });

  addRoute('GET', '/updates/check', async () => {
    return jsonResponse({ available: false, data: { available: false } });
  }, { public: true });

  addRoute('GET', '/plugins', async () => {
    return jsonResponse({
      plugins: registry.getPlugins().map((p) => ({
        id: p.id,
        name: p.name,
        version: p.version ?? '0.1.0',
        description: p.description ?? '',
        blocks: p.blocks ?? [],
      })),
      blocks: registry.getAllBlocks(),
    });
  });

  // Combined editor hydration endpoint used by YCodeBuilderMain
  addRoute('GET', '/editor/init', async ({ context }) => {
    const reqCtx = context.requestContext;
    const pages = await config.dataAdapter.listPages(reqCtx);
    const drafts: PageLayers[] = [];
    for (const page of pages) {
      const pl = await config.dataAdapter.getPageLayers(page.id, { published: false }, reqCtx);
      if (pl) drafts.push(pl);
    }
    const [components, styles, folders, assets, assetFolders, fonts, collections, locales] = await Promise.all([
      config.dataAdapter.listComponents(reqCtx),
      config.dataAdapter.listStyles(reqCtx),
      config.dataAdapter.getPluginState<unknown[]>('core', 'folders', reqCtx),
      config.dataAdapter.getPluginState<unknown[]>('core', 'assets', reqCtx),
      config.dataAdapter.getPluginState<unknown[]>('core', 'assetFolders', reqCtx),
      config.dataAdapter.getPluginState<unknown[]>('core', 'fonts', reqCtx),
      config.dataAdapter.getPluginState<unknown[]>('core', 'collections', reqCtx),
      config.dataAdapter.getPluginState<unknown[]>('core', 'locales', reqCtx),
    ]);

    return jsonResponse({
      data: {
        pages,
        drafts,
        folders: folders ?? [],
        components,
        styles,
        settings: [],
        collections: collections ?? [],
        locales: locales ?? [],
        assets: assets ?? [],
        assetFolders: assetFolders ?? [],
        fonts: fonts ?? [],
      },
    });
  });

  // Pages routes
  addRoute('GET', '/pages', async ({ query, context }) => {
    let pages = await config.dataAdapter.listPages(context.requestContext);
    if (query.get('is_published') === 'true') {
      pages = pages.filter((p) => p.is_published);
    }
    return jsonResponse({ pages, data: pages });
  });

  addRoute('GET', '/pages/drafts', async ({ context }) => {
    const pages = await config.dataAdapter.listPages(context.requestContext);
    const drafts: PageLayers[] = [];
    for (const page of pages) {
      const pl = await config.dataAdapter.getPageLayers(page.id, { published: false }, context.requestContext);
      if (pl) drafts.push(pl);
    }
    return jsonResponse({ data: drafts });
  });

  addRoute('GET', '/pages/unpublished', async ({ context }) => {
    const pages = await config.dataAdapter.listPages(context.requestContext);
    const unpublished = pages.filter((p) => !p.is_published);
    return jsonResponse({ data: unpublished });
  });

  addRoute('POST', '/pages', async ({ json, context }) => {
    const body = await json<CreatePageInput>();
    if (!body?.name || !body?.slug) {
      return jsonResponse({ error: 'name and slug are required' }, 400);
    }
    const page = await config.dataAdapter.createPage(body, context.requestContext);
    const pageLayers = await config.dataAdapter.getPageLayers(page.id, { published: false }, context.requestContext);
    return jsonResponse({ page, pageLayers, data: page }, 201);
  });

  addRoute('GET', '/pages/:id', async ({ params, context }) => {
    const page = await config.dataAdapter.getPage(params.id, context.requestContext);
    if (!page) return jsonResponse({ error: 'Page not found' }, 404);
    return jsonResponse({ page, data: page });
  });

  const handleUpdatePage = async ({ params, json, context }: YcodeRouteRequest) => {
    const patch = await json<UpdatePageInput>();
    const page = await config.dataAdapter.updatePage(params.id, patch, context.requestContext);
    return jsonResponse({ page, data: page });
  };
  addRoute('PATCH', '/pages/:id', handleUpdatePage);
  addRoute('PUT', '/pages/:id', handleUpdatePage);

  addRoute('DELETE', '/pages/:id', async ({ params, context }) => {
    await config.dataAdapter.deletePage(params.id, context.requestContext);
    return jsonResponse({ deleted: true, data: null });
  });

  addRoute('POST', '/pages/:id/duplicate', async ({ params, context }) => {
    const existing = await config.dataAdapter.getPage(params.id, context.requestContext);
    if (!existing) return jsonResponse({ error: 'Page not found' }, 404);
    const layers = await config.dataAdapter.getPageLayers(params.id, { published: false }, context.requestContext);
    const copy = await config.dataAdapter.createPage(
      {
        name: `${existing.name} Copy`,
        slug: `${existing.slug === '/' ? '/home' : existing.slug}-copy-${Date.now().toString(36)}`,
        layers: layers?.layers,
      },
      context.requestContext,
    );
    return jsonResponse({ page: copy, data: copy }, 201);
  });

  // Layers endpoints (supports both `/pages/:id/layers` and real Ycode's `/layers?page_id=...`)
  const saveDraftLayersForPage = async (
    pageId: string,
    layers: Layer[],
    requestContext: YcodeRequestContext,
  ) => {
    const transformed = await registry.runBeforeSavePage(
      pageId,
      layers,
      (pluginId) => createPluginContext(pluginId, requestContext),
    );
    const generatedCss = config.compileCss
      ? await config.compileCss(transformed)
      : undefined;
    const pageLayers = await config.dataAdapter.savePageLayers(
      pageId,
      transformed,
      { generatedCss, published: false },
      requestContext,
    );
    await registry.runAfterSavePage(
      pageId,
      transformed,
      (pluginId) => createPluginContext(pluginId, requestContext),
    );
    return pageLayers;
  };

  addRoute('GET', '/pages/:id/layers', async ({ params, query, context }) => {
    const published = query.get('published') === 'true';
    const pageLayers = await config.dataAdapter.getPageLayers(
      params.id,
      { published },
      context.requestContext,
    );
    if (!pageLayers) return jsonResponse({ error: 'Page layers not found' }, 404);
    return jsonResponse({ pageLayers, data: pageLayers });
  });

  addRoute('PUT', '/pages/:id/layers', async ({ params, json, context }) => {
    const body = await json<{ layers: Layer[] }>();
    if (!Array.isArray(body?.layers)) {
      return jsonResponse({ error: 'layers array is required' }, 400);
    }
    const pageLayers = await saveDraftLayersForPage(params.id, body.layers, context.requestContext);
    return jsonResponse({ pageLayers, data: pageLayers });
  });

  addRoute('GET', '/layers', async ({ query, context }) => {
    const pageId = query.get('page_id');
    if (!pageId) return jsonResponse({ error: 'page_id is required' }, 400);
    const published = query.get('is_published') === 'true';
    const pageLayers = await config.dataAdapter.getPageLayers(
      pageId,
      { published },
      context.requestContext,
    );
    if (!pageLayers) return jsonResponse({ error: 'Page layers not found' }, 404);
    return jsonResponse({ pageLayers, data: pageLayers });
  });

  addRoute('PUT', '/layers', async ({ query, json, context }) => {
    const pageId = query.get('page_id');
    if (!pageId) return jsonResponse({ error: 'page_id is required' }, 400);
    const body = await json<{ layers: Layer[] }>();
    if (!Array.isArray(body?.layers)) {
      return jsonResponse({ error: 'layers array is required' }, 400);
    }
    const pageLayers = await saveDraftLayersForPage(pageId, body.layers, context.requestContext);
    return jsonResponse({ pageLayers, data: pageLayers });
  });

  // Publishing endpoints (supports both `/pages/:id/publish` and real Ycode's `/publish` + `/publish/preview`)
  addRoute('POST', '/pages/:id/publish', async ({ params, context }) => {
    const draft = await config.dataAdapter.getPageLayers(
      params.id,
      { published: false },
      context.requestContext,
    );
    const layers = draft?.layers ?? [];
    const generatedCss = config.compileCss
      ? await config.compileCss(layers)
      : draft?.generated_css;
    const result = await config.dataAdapter.publishPage(
      params.id,
      { generatedCss },
      context.requestContext,
    );
    await registry.runPublishPage(
      params.id,
      result.page,
      result.pageLayers.layers,
      (pluginId) => createPluginContext(pluginId, context.requestContext),
    );
    return jsonResponse({ ...result, data: result });
  }, { action: 'publish' });

  addRoute('GET', '/publish/preview', async ({ context }) => {
    const pages = await config.dataAdapter.listPages(context.requestContext);
    const pending = pages.filter((p) => p.is_publishable);
    return jsonResponse({
      data: {
        pages: pending.length,
        collections: 0,
        collectionItems: 0,
        components: 0,
        layerStyles: 0,
        assets: 0,
        translations: 0,
        globalVariables: 0,
        changes: {
          pages: pending.map((p) => ({
            id: p.id,
            name: p.name,
            status: p.is_published ? 'modified' : 'new',
          })),
          components: [],
        },
        total: pending.length,
      },
    });
  });

  addRoute('POST', '/publish', async ({ json, context }) => {
    const body = await json<{ pageIds?: string[]; publishAll?: boolean }>().catch(() => ({ pageIds: undefined, publishAll: true }));
    const allPages = await config.dataAdapter.listPages(context.requestContext);
    const targetIds = body?.pageIds && body.pageIds.length > 0
      ? body.pageIds
      : allPages.filter((p) => p.is_publishable).map((p) => p.id);

    let publishedCount = 0;
    for (const pageId of targetIds) {
      const draft = await config.dataAdapter.getPageLayers(pageId, { published: false }, context.requestContext);
      const layers = draft?.layers ?? [];
      const generatedCss = config.compileCss ? await config.compileCss(layers) : draft?.generated_css;
      const result = await config.dataAdapter.publishPage(pageId, { generatedCss }, context.requestContext);
      await registry.runPublishPage(
        pageId,
        result.page,
        result.pageLayers.layers,
        (pluginId) => createPluginContext(pluginId, context.requestContext),
      );
      publishedCount += 1;
    }

    const now = new Date().toISOString();
    return jsonResponse({
      data: {
        changes: {
          folders: 0,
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
  }, { action: 'publish' });

  addRoute('POST', '/css/generate-pages', async ({ json, context }) => {
    const body = await json<{ pageIds?: string[] }>().catch(() => ({ pageIds: [] }));
    const results: Record<string, string> = {};
    for (const pageId of body.pageIds ?? []) {
      const draft = await config.dataAdapter.getPageLayers(pageId, { published: false }, context.requestContext);
      if (draft && config.compileCss) {
        const css = await config.compileCss(draft.layers);
        await config.dataAdapter.savePageLayers(pageId, draft.layers, { generatedCss: css, published: false }, context.requestContext);
        results[pageId] = css;
      }
    }
    return jsonResponse({ data: { generated: Object.keys(results).length } });
  });

  // Folders routes
  addRoute('GET', '/folders', async ({ context }) => {
    const folders = (await config.dataAdapter.getPluginState<unknown[]>('core', 'folders', context.requestContext)) ?? [];
    return jsonResponse({ data: folders });
  });

  addRoute('POST', '/folders', async ({ json, context }) => {
    const body = await json<Record<string, unknown>>();
    const folders = (await config.dataAdapter.getPluginState<Array<Record<string, unknown>>>('core', 'folders', context.requestContext)) ?? [];
    const now = new Date().toISOString();
    const created = { id: generateId('fld'), created_at: now, updated_at: now, deleted_at: null, ...body };
    folders.push(created);
    await config.dataAdapter.setPluginState('core', 'folders', folders, context.requestContext);
    return jsonResponse({ data: created }, 201);
  });

  addRoute('PUT', '/folders/:id', async ({ params, json, context }) => {
    const patch = await json<Record<string, unknown>>();
    const folders = (await config.dataAdapter.getPluginState<Array<Record<string, unknown>>>('core', 'folders', context.requestContext)) ?? [];
    let updated: Record<string, unknown> | null = null;
    const next = folders.map((f) => {
      if (f.id === params.id) {
        updated = { ...f, ...patch, updated_at: new Date().toISOString() };
        return updated;
      }
      return f;
    });
    await config.dataAdapter.setPluginState('core', 'folders', next, context.requestContext);
    return jsonResponse({ data: updated });
  });

  addRoute('DELETE', '/folders/:id', async ({ params, context }) => {
    const folders = (await config.dataAdapter.getPluginState<Array<Record<string, unknown>>>('core', 'folders', context.requestContext)) ?? [];
    await config.dataAdapter.setPluginState(
      'core',
      'folders',
      folders.filter((f) => f.id !== params.id),
      context.requestContext,
    );
    return jsonResponse({ data: null });
  });

  // Components routes
  addRoute('GET', '/components', async ({ context }) => {
    const components = await config.dataAdapter.listComponents(context.requestContext);
    return jsonResponse({ components, data: components });
  });

  addRoute('GET', '/components/unpublished', async ({ context }) => {
    const components = await config.dataAdapter.listComponents(context.requestContext);
    return jsonResponse({ data: components.filter((c) => !c.is_published) });
  });

  addRoute('GET', '/components/:id', async ({ params, context }) => {
    const component = await config.dataAdapter.getComponent(params.id, context.requestContext);
    if (!component) return jsonResponse({ error: 'Component not found' }, 404);
    return jsonResponse({ component, data: component });
  });

  addRoute('POST', '/components', async ({ json, context }) => {
    const body = await json<Partial<Component>>();
    const now = new Date().toISOString();
    const component: Component = {
      id: body.id ?? generateId('cmp'),
      name: body.name ?? 'Component',
      layers: body.layers ?? [],
      variants: body.variants,
      is_published: false,
      folder: body.folder ?? null,
      created_at: body.created_at ?? now,
      updated_at: now,
      deleted_at: null,
    };
    const saved = await config.dataAdapter.saveComponent(component, context.requestContext);
    return jsonResponse({ component: saved, data: saved }, 201);
  });

  const handleUpdateComponent = async ({ params, json, context }: YcodeRouteRequest) => {
    const existing = await config.dataAdapter.getComponent(params.id, context.requestContext);
    if (!existing) return jsonResponse({ error: 'Component not found' }, 404);
    const patch = await json<Partial<Component>>();
    const component = await config.dataAdapter.saveComponent(
      { ...existing, ...patch, id: params.id, updated_at: new Date().toISOString() },
      context.requestContext,
    );
    return jsonResponse({ component, data: component });
  };
  addRoute('PATCH', '/components/:id', handleUpdateComponent);
  addRoute('PUT', '/components/:id', handleUpdateComponent);

  addRoute('DELETE', '/components/:id', async ({ params, context }) => {
    await config.dataAdapter.deleteComponent(params.id, context.requestContext);
    return jsonResponse({ deleted: true, data: null });
  });

  // Styles routes (`/styles` and `/layer-styles`)
  const listStylesHandler = async ({ context }: YcodeRouteRequest) => {
    const styles = await config.dataAdapter.listStyles(context.requestContext);
    return jsonResponse({ styles, data: styles });
  };
  addRoute('GET', '/styles', listStylesHandler);
  addRoute('GET', '/layer-styles', listStylesHandler);
  addRoute('GET', '/layer-styles/unpublished', async ({ context }) => {
    const styles = await config.dataAdapter.listStyles(context.requestContext);
    return jsonResponse({ data: styles.filter((s) => !s.is_published) });
  });

  const createStyleHandler = async ({ json, context }: YcodeRouteRequest) => {
    const body = await json<Partial<LayerStyle>>();
    const now = new Date().toISOString();
    const style = await config.dataAdapter.saveStyle(
      {
        id: body.id ?? generateId('sty'),
        name: body.name ?? 'Style',
        classes: body.classes ?? '',
        design: body.design,
        group: body.group,
        kind: body.kind,
        is_published: false,
        created_at: body.created_at ?? now,
        updated_at: now,
      },
      context.requestContext,
    );
    return jsonResponse({ style, data: style }, 201);
  };
  addRoute('POST', '/styles', createStyleHandler);
  addRoute('POST', '/layer-styles', createStyleHandler);

  const updateStyleHandler = async ({ params, json, context }: YcodeRouteRequest) => {
    const styles = await config.dataAdapter.listStyles(context.requestContext);
    const existing = styles.find((s) => s.id === params.id);
    if (!existing) return jsonResponse({ error: 'Style not found' }, 404);
    const patch = await json<Partial<LayerStyle>>();
    const style = await config.dataAdapter.saveStyle(
      { ...existing, ...patch, id: params.id, updated_at: new Date().toISOString() },
      context.requestContext,
    );
    return jsonResponse({ style, data: style });
  };
  addRoute('PATCH', '/styles/:id', updateStyleHandler);
  addRoute('PUT', '/styles/:id', updateStyleHandler);
  addRoute('PATCH', '/layer-styles/:id', updateStyleHandler);
  addRoute('PUT', '/layer-styles/:id', updateStyleHandler);

  const deleteStyleHandler = async ({ params, context }: YcodeRouteRequest) => {
    await config.dataAdapter.deleteStyle(params.id, context.requestContext);
    return jsonResponse({ deleted: true, data: null });
  };
  addRoute('DELETE', '/styles/:id', deleteStyleHandler);
  addRoute('DELETE', '/layer-styles/:id', deleteStyleHandler);

  // Color variables
  addRoute('GET', '/color-variables', async ({ context }) => {
    const list = await config.dataAdapter.listColorVariables(context.requestContext);
    return jsonResponse({ data: list });
  });
  addRoute('POST', '/color-variables', async ({ json, context }) => {
    const body = await json<Partial<ColorVariable>>();
    const now = new Date().toISOString();
    const saved = await config.dataAdapter.saveColorVariable(
      {
        id: body.id ?? generateId('clr'),
        name: body.name ?? 'Color',
        value: body.value ?? '#000000',
        created_at: now,
        updated_at: now,
      },
      context.requestContext,
    );
    return jsonResponse({ data: saved }, 201);
  });

  // Built-in Google Fonts catalog & settings endpoints
  const DEFAULT_GOOGLE_FONTS = [
    { family: 'Inter', variants: ['300', '400', '500', '600', '700'], category: 'sans-serif' },
    { family: 'Roboto', variants: ['300', '400', '500', '700'], category: 'sans-serif' },
    { family: 'Open Sans', variants: ['400', '500', '600', '700'], category: 'sans-serif' },
    { family: 'Lato', variants: ['400', '700'], category: 'sans-serif' },
    { family: 'Montserrat', variants: ['400', '500', '600', '700'], category: 'sans-serif' },
    { family: 'Poppins', variants: ['400', '500', '600', '700'], category: 'sans-serif' },
    { family: 'Plus Jakarta Sans', variants: ['400', '500', '600', '700'], category: 'sans-serif' },
    { family: 'DM Sans', variants: ['400', '500', '700'], category: 'sans-serif' },
    { family: 'Space Grotesk', variants: ['400', '500', '600', '700'], category: 'sans-serif' },
    { family: 'Manrope', variants: ['400', '500', '600', '700'], category: 'sans-serif' },
    { family: 'Outfit', variants: ['400', '500', '600', '700'], category: 'sans-serif' },
    { family: 'Geist', variants: ['400', '500', '600', '700'], category: 'sans-serif' },
    { family: 'Work Sans', variants: ['400', '500', '600', '700'], category: 'sans-serif' },
    { family: 'Nunito', variants: ['400', '500', '600', '700'], category: 'sans-serif' },
    { family: 'Raleway', variants: ['400', '500', '600', '700'], category: 'sans-serif' },
    { family: 'Source Sans 3', variants: ['400', '500', '600', '700'], category: 'sans-serif' },
    { family: 'Oswald', variants: ['400', '500', '600', '700'], category: 'sans-serif' },
    { family: 'Sora', variants: ['400', '500', '600', '700'], category: 'sans-serif' },
    { family: 'Syne', variants: ['400', '500', '600', '700'], category: 'sans-serif' },
    { family: 'Bricolage Grotesque', variants: ['400', '500', '600', '700'], category: 'sans-serif' },
    { family: 'Archivo', variants: ['400', '500', '600', '700'], category: 'sans-serif' },
    { family: 'Rubik', variants: ['400', '500', '600', '700'], category: 'sans-serif' },
    { family: 'Mulish', variants: ['400', '500', '600', '700'], category: 'sans-serif' },
    { family: 'Barlow', variants: ['400', '500', '600', '700'], category: 'sans-serif' },
    { family: 'Quicksand', variants: ['400', '500', '600', '700'], category: 'sans-serif' },
    { family: 'IBM Plex Sans', variants: ['400', '500', '600', '700'], category: 'sans-serif' },
    { family: 'Playfair Display', variants: ['400', '500', '600', '700'], category: 'serif' },
    { family: 'Merriweather', variants: ['400', '700'], category: 'serif' },
    { family: 'Fraunces', variants: ['400', '500', '600', '700'], category: 'serif' },
    { family: 'Lora', variants: ['400', '500', '600', '700'], category: 'serif' },
    { family: 'PT Serif', variants: ['400', '700'], category: 'serif' },
    { family: 'Crimson Pro', variants: ['400', '500', '600', '700'], category: 'serif' },
    { family: 'Instrument Serif', variants: ['400'], category: 'serif' },
    { family: 'JetBrains Mono', variants: ['400', '500', '600', '700'], category: 'monospace' },
    { family: 'Fira Code', variants: ['400', '500', '600', '700'], category: 'monospace' },
    { family: 'IBM Plex Mono', variants: ['400', '500', '600', '700'], category: 'monospace' },
  ];

  // Safe defaults for optional Ycode subsystems (Phase 2 plugins)
  for (const emptyListPath of ['/fonts', '/assets', '/asset-folders', '/collections', '/collections/fields', '/locales', '/globals', '/versions', '/layouts']) {
    addRoute('GET', emptyListPath, async () => jsonResponse({ data: [] }));
  }
  addRoute('GET', '/fonts/google', async () => jsonResponse({ data: DEFAULT_GOOGLE_FONTS }));
  addRoute('POST', '/versions', async () => jsonResponse({ data: { id: generateId('ver') } }, 201));
  addRoute('GET', '/settings', async ({ context }) => {
    const snapshot = await config.dataAdapter.exportProjectData?.(context.requestContext);
    const entries = Object.entries(snapshot?.settings ?? {}).map(([key, value]) => ({ id: key, key, value }));
    return jsonResponse({ data: entries });
  });
  addRoute('POST', '/settings/batch', async () => jsonResponse({ data: { count: 0 } }));
  addRoute('POST', '/cache/clear-all', async () => jsonResponse({ data: { success: true } }));

  // Mount plugin routes BEFORE parameterized `/settings/:key` so static plugin routes (e.g. `/settings/agent`) win
  for (const { pluginId, fullPath, route } of registry.getAllServerRoutes()) {
    addRoute(route.method, fullPath, route.handler, {
      public: route.public,
      pluginId,
    });
  }

  addRoute('GET', '/settings/:key', async ({ params, context }) => {
    const value = await config.dataAdapter.getSetting(params.key, context.requestContext);
    if (value === undefined || value === null) {
      return jsonResponse({ error: 'Setting not found' }, 404);
    }
    return jsonResponse({ data: value });
  });
  addRoute('PUT', '/settings/:key', async ({ params, json, context }) => {
    const body = await json<{ value?: unknown }>();
    if (body?.value === undefined) {
      return jsonResponse({ error: 'Missing value in request body' }, 400);
    }
    await config.dataAdapter.setSetting(params.key, body.value, context.requestContext);
    return jsonResponse({
      data: { key: params.key, value: body.value },
      message: 'Setting updated successfully',
    });
  });

  const resolveRequestContext = async (request: Request): Promise<YcodeRequestContext> => {
    if (config.resolveContext) {
      return config.resolveContext(request);
    }
    return {
      tenantId: request.headers.get('x-ycode-tenant-id') ?? undefined,
      siteId: request.headers.get('x-ycode-site-id') ?? undefined,
      headers: request.headers,
      signal: request.signal,
    };
  };

  const server: YcodeServerInstance = {
    basePath,
    dataAdapter: config.dataAdapter,
    storageAdapter: config.storageAdapter,
    authAdapter: config.authAdapter,
    realtimeAdapter: config.realtimeAdapter,
    compileCss: config.compileCss,
    registry,
    createPluginContext,
    resolveRequestContext,
    getRegisteredBlocks() {
      return registry.getAllBlocks();
    },
    getAllAgentTools() {
      return registry.getAllAgentTools();
    },
    getAgentPrompts(ctx) {
      return registry.getAgentPrompts((pid) => createPluginContext(pid, ctx.requestContext));
    },
    hasPlugin(pluginId) {
      return registry.hasPlugin(pluginId);
    },
    async handleRequest(request: Request): Promise<Response> {
      try {
        const url = new URL(request.url);
        const relPath = stripBasePath(url.pathname, basePath);
        const actualSegments = splitPath(relPath);
        const method = request.method.toUpperCase() as YcodeHttpMethod;

        let matched: { route: CompiledRoute; params: Record<string, string> } | null = null;
        for (const route of routes) {
          if (route.method !== method) continue;
          const params = matchSegments(route.segments, actualSegments);
          if (params) {
            matched = { route, params };
            break;
          }
        }

        if (!matched) {
          return jsonResponse({ error: `Route not found: ${method} ${relPath}` }, 404);
        }

        const reqCtx = await resolveRequestContext(request);
        if (!matched.route.public && config.authAdapter) {
          const user = reqCtx.user ?? (await config.authAdapter.resolveUser(request, reqCtx));
          reqCtx.user = user;
          if (!user) {
            return jsonResponse({ error: 'Not authenticated' }, 401);
          }
          const allowed = await config.authAdapter.canAccess(
            user,
            matched.route.action,
            matched.route.resource,
            reqCtx,
          );
          if (!allowed) {
            return jsonResponse({ error: 'Forbidden' }, 403);
          }
        }

        let cachedJson: unknown;
        let hasParsedJson = false;
        const routeReq: YcodeRouteRequest = {
          request,
          params: matched.params,
          query: url.searchParams,
          context: createPluginContext(matched.route.pluginId, reqCtx),
          async json<T = unknown>(): Promise<T> {
            if (!hasParsedJson) {
              cachedJson = await request.json();
              hasParsedJson = true;
            }
            return cachedJson as T;
          },
        };

        return await matched.route.handler(routeReq);
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Internal server error';
        return jsonResponse({ error: message }, 500);
      }
    },
  };

  return server;
}
