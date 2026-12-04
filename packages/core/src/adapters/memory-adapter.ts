import { createStarterPageLayers, createStarterProjectData, generateId } from '../engine/layer-tree';
import type {
  CreatePageInput,
  DataAdapter,
  UpdatePageInput,
  YcodeRequestContext,
} from '../types/adapters';
import type {
  ColorVariable,
  Component,
  Layer,
  LayerStyle,
  Page,
  PageLayers,
  YcodeProjectData,
} from '../types/schema';

export interface MemoryAdapterOptions {
  onChange?: (data: YcodeProjectData, namespace: string) => void;
}

interface NamespaceBucket {
  data: YcodeProjectData;
  pluginState: Map<string, unknown>;
}

function getNamespace(ctx?: YcodeRequestContext): string {
  return `${ctx?.tenantId ?? 'default'}:${ctx?.siteId ?? 'default'}`;
}

function normalizeSlug(slug: string): string {
  if (!slug || slug === '/') return '/';
  return slug.startsWith('/') ? slug : `/${slug}`;
}

function buildInitialData(initial?: Partial<YcodeProjectData>): YcodeProjectData {
  if (!initial || !initial.pages || initial.pages.length === 0) {
    const starter = createStarterProjectData();
    return {
      ...starter,
      ...initial,
      pages: initial?.pages?.length ? structuredClone(initial.pages) : starter.pages,
      pageLayers: initial?.pageLayers ? structuredClone(initial.pageLayers) : starter.pageLayers,
      publishedPageLayers: initial?.publishedPageLayers
        ? structuredClone(initial.publishedPageLayers)
        : starter.publishedPageLayers,
      components: initial?.components ? structuredClone(initial.components) : starter.components,
      layerStyles: initial?.layerStyles ? structuredClone(initial.layerStyles) : starter.layerStyles,
      colorVariables: initial?.colorVariables ? structuredClone(initial.colorVariables) : starter.colorVariables,
      settings: initial?.settings ? structuredClone(initial.settings) : starter.settings,
    };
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

/**
 * Zero-config in-memory / JSON DataAdapter with strict multi-tenant namespace isolation.
 */
export function createMemoryDataAdapter(
  initialData?: Partial<YcodeProjectData>,
  options?: MemoryAdapterOptions,
): DataAdapter {
  const buckets = new Map<string, NamespaceBucket>();

  const getBucket = (ctx?: YcodeRequestContext): NamespaceBucket => {
    const ns = getNamespace(ctx);
    let bucket = buckets.get(ns);
    if (!bucket) {
      bucket = {
        data: buildInitialData(initialData),
        pluginState: new Map(),
      };
      buckets.set(ns, bucket);
    }
    return bucket;
  };

  const notify = (bucket: NamespaceBucket, ctx?: YcodeRequestContext) => {
    options?.onChange?.(structuredClone(bucket.data), getNamespace(ctx));
  };

  return {
    async listPages(ctx) {
      const { data } = getBucket(ctx);
      return structuredClone(
        data.pages.filter((p) => !p.deleted_at).sort((a, b) => a.order - b.order),
      );
    },

    async getPage(id, ctx) {
      const { data } = getBucket(ctx);
      const found = data.pages.find((p) => p.id === id && !p.deleted_at);
      return found ? structuredClone(found) : null;
    },

    async getPageBySlug(slug, ctx) {
      const { data } = getBucket(ctx);
      const target = normalizeSlug(slug);
      const found = data.pages.find((p) => normalizeSlug(p.slug) === target && !p.deleted_at);
      return found ? structuredClone(found) : null;
    },

    async createPage(input: CreatePageInput, ctx) {
      const bucket = getBucket(ctx);
      const now = new Date().toISOString();
      const id = generateId('page');
      const slug = normalizeSlug(input.slug);
      const page: Page = {
        id,
        name: input.name,
        slug,
        page_folder_id: input.page_folder_id ?? null,
        order: input.order ?? bucket.data.pages.length,
        depth: input.depth ?? 0,
        is_index: input.is_index ?? slug === '/',
        is_dynamic: false,
        error_page: input.error_page ?? null,
        settings: input.settings ?? { seo: { title: input.name } },
        is_published: false,
        is_publishable: input.is_publishable ?? true,
        created_at: now,
        updated_at: now,
        deleted_at: null,
      };
      bucket.data.pages.push(page);
      bucket.data.pageLayers[id] = {
        id: `pl_${id}_draft`,
        page_id: id,
        layers: structuredClone(input.layers ?? createStarterPageLayers()),
        is_published: false,
        created_at: now,
        updated_at: now,
        deleted_at: null,
      };
      notify(bucket, ctx);
      return structuredClone(page);
    },

    async updatePage(id: string, patch: UpdatePageInput, ctx) {
      const bucket = getBucket(ctx);
      const idx = bucket.data.pages.findIndex((p) => p.id === id && !p.deleted_at);
      if (idx === -1) throw new Error(`Page "${id}" not found`);
      const existing = bucket.data.pages[idx];
      const updated: Page = {
        ...existing,
        ...patch,
        slug: patch.slug !== undefined ? normalizeSlug(patch.slug) : existing.slug,
        settings: patch.settings ? { ...existing.settings, ...patch.settings } : existing.settings,
        updated_at: new Date().toISOString(),
      };
      bucket.data.pages[idx] = updated;
      notify(bucket, ctx);
      return structuredClone(updated);
    },

    async deletePage(id, ctx) {
      const bucket = getBucket(ctx);
      bucket.data.pages = bucket.data.pages.filter((p) => p.id !== id);
      delete bucket.data.pageLayers[id];
      if (bucket.data.publishedPageLayers) {
        delete bucket.data.publishedPageLayers[id];
      }
      notify(bucket, ctx);
    },

    async getPageLayers(pageId, opts, ctx) {
      const { data } = getBucket(ctx);
      const record = opts?.published
        ? data.publishedPageLayers?.[pageId]
        : data.pageLayers[pageId];
      return record ? structuredClone(record) : null;
    },

    async savePageLayers(pageId: string, layers: Layer[], opts, ctx) {
      const bucket = getBucket(ctx);
      const now = new Date().toISOString();
      const targetMap = opts?.published
        ? (bucket.data.publishedPageLayers ??= {})
        : bucket.data.pageLayers;

      const existing = targetMap[pageId];
      const next: PageLayers = {
        id: existing?.id ?? `pl_${pageId}_${opts?.published ? 'pub' : 'draft'}`,
        page_id: pageId,
        layers: structuredClone(layers),
        is_published: Boolean(opts?.published),
        generated_css: opts?.generatedCss ?? existing?.generated_css,
        created_at: existing?.created_at ?? now,
        updated_at: now,
        deleted_at: null,
      };
      targetMap[pageId] = next;
      notify(bucket, ctx);
      return structuredClone(next);
    },

    async publishPage(pageId, opts, ctx) {
      const bucket = getBucket(ctx);
      const pageIdx = bucket.data.pages.findIndex((p) => p.id === pageId && !p.deleted_at);
      if (pageIdx === -1) throw new Error(`Page "${pageId}" not found`);

      const now = new Date().toISOString();
      const draft = bucket.data.pageLayers[pageId];
      const layersToPublish = structuredClone(draft?.layers ?? createStarterPageLayers());

      bucket.data.publishedPageLayers ??= {};
      const publishedLayers: PageLayers = {
        id: `pl_${pageId}_pub`,
        page_id: pageId,
        layers: layersToPublish,
        is_published: true,
        generated_css: opts?.generatedCss ?? draft?.generated_css,
        created_at: bucket.data.publishedPageLayers[pageId]?.created_at ?? now,
        updated_at: now,
        deleted_at: null,
      };
      bucket.data.publishedPageLayers[pageId] = publishedLayers;

      const updatedPage: Page = {
        ...bucket.data.pages[pageIdx],
        is_published: true,
        updated_at: now,
      };
      bucket.data.pages[pageIdx] = updatedPage;
      notify(bucket, ctx);

      return {
        page: structuredClone(updatedPage),
        pageLayers: structuredClone(publishedLayers),
      };
    },

    async listComponents(ctx) {
      return structuredClone(getBucket(ctx).data.components.filter((c) => !c.deleted_at));
    },

    async getComponent(id, ctx) {
      const found = getBucket(ctx).data.components.find((c) => c.id === id && !c.deleted_at);
      return found ? structuredClone(found) : null;
    },

    async saveComponent(component: Component, ctx) {
      const bucket = getBucket(ctx);
      const idx = bucket.data.components.findIndex((c) => c.id === component.id);
      const copy = structuredClone(component);
      if (idx === -1) {
        bucket.data.components.push(copy);
      } else {
        bucket.data.components[idx] = copy;
      }
      notify(bucket, ctx);
      return structuredClone(copy);
    },

    async deleteComponent(id, ctx) {
      const bucket = getBucket(ctx);
      bucket.data.components = bucket.data.components.filter((c) => c.id !== id);
      notify(bucket, ctx);
    },

    async listStyles(ctx) {
      return structuredClone(getBucket(ctx).data.layerStyles.filter((s) => !s.deleted_at));
    },

    async saveStyle(style: LayerStyle, ctx) {
      const bucket = getBucket(ctx);
      const idx = bucket.data.layerStyles.findIndex((s) => s.id === style.id);
      const copy = structuredClone(style);
      if (idx === -1) {
        bucket.data.layerStyles.push(copy);
      } else {
        bucket.data.layerStyles[idx] = copy;
      }
      notify(bucket, ctx);
      return structuredClone(copy);
    },

    async deleteStyle(id, ctx) {
      const bucket = getBucket(ctx);
      bucket.data.layerStyles = bucket.data.layerStyles.filter((s) => s.id !== id);
      notify(bucket, ctx);
    },

    async listColorVariables(ctx) {
      return structuredClone(getBucket(ctx).data.colorVariables);
    },

    async saveColorVariable(variable: ColorVariable, ctx) {
      const bucket = getBucket(ctx);
      const idx = bucket.data.colorVariables.findIndex((v) => v.id === variable.id);
      const copy = structuredClone(variable);
      if (idx === -1) {
        bucket.data.colorVariables.push(copy);
      } else {
        bucket.data.colorVariables[idx] = copy;
      }
      notify(bucket, ctx);
      return structuredClone(copy);
    },

    async getSetting<T = unknown>(key: string, ctx?: YcodeRequestContext): Promise<T | null> {
      const val = getBucket(ctx).data.settings[key];
      return val === undefined ? null : (structuredClone(val) as T);
    },

    async setSetting<T = unknown>(key: string, value: T, ctx?: YcodeRequestContext): Promise<void> {
      const bucket = getBucket(ctx);
      bucket.data.settings[key] = structuredClone(value);
      notify(bucket, ctx);
    },

    async getPluginState<T = unknown>(
      pluginId: string,
      key: string,
      ctx?: YcodeRequestContext,
    ): Promise<T | null> {
      const val = getBucket(ctx).pluginState.get(`${pluginId}:${key}`);
      return val === undefined ? null : (structuredClone(val) as T);
    },

    async setPluginState<T = unknown>(
      pluginId: string,
      key: string,
      value: T,
      ctx?: YcodeRequestContext,
    ): Promise<void> {
      getBucket(ctx).pluginState.set(`${pluginId}:${key}`, structuredClone(value));
    },

    async exportProjectData(ctx) {
      return structuredClone(getBucket(ctx).data);
    },

    async importProjectData(data, ctx) {
      const bucket = getBucket(ctx);
      bucket.data = buildInitialData(data);
      notify(bucket, ctx);
    },
  };
}
