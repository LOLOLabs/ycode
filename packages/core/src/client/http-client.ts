import type { Component, Layer, LayerStyle, Page, PageLayers } from '../types/schema';

export interface YcodeClientOptions {
  basePath?: string;
  tenantId?: string;
  siteId?: string;
  headers?: Record<string, string>;
  fetch?: typeof globalThis.fetch;
}

export interface YcodeClient {
  readonly basePath: string;
  request(path: string, init?: RequestInit): Promise<Response>;
  requestJson<T = unknown>(path: string, init?: RequestInit): Promise<T>;
  streamSse<T = unknown>(
    path: string,
    body: unknown,
    signal?: AbortSignal,
  ): AsyncIterable<T>;
  listPages(): Promise<Page[]>;
  createPage(input: { name: string; slug: string; layers?: Layer[] }): Promise<{ page: Page; pageLayers: PageLayers }>;
  updatePage(id: string, patch: Partial<Page>): Promise<Page>;
  deletePage(id: string): Promise<void>;
  getPageLayers(pageId: string, published?: boolean): Promise<PageLayers>;
  savePageLayers(pageId: string, layers: Layer[]): Promise<PageLayers>;
  publishPage(pageId: string): Promise<{ page: Page; pageLayers: PageLayers }>;
  listComponents(): Promise<Component[]>;
  listStyles(): Promise<LayerStyle[]>;
}

export function createYcodeClient(options: YcodeClientOptions = {}): YcodeClient {
  const basePath = (options.basePath ?? '/api/ycode').replace(/\/+$/, '');
  const fetchFn = options.fetch ?? globalThis.fetch;

  const buildHeaders = (extra?: HeadersInit): Headers => {
    const headers = new Headers(options.headers);
    if (options.tenantId) headers.set('x-ycode-tenant-id', options.tenantId);
    if (options.siteId) headers.set('x-ycode-site-id', options.siteId);
    if (extra) {
      new Headers(extra).forEach((v, k) => headers.set(k, v));
    }
    return headers;
  };

  const request = async (path: string, init: RequestInit = {}): Promise<Response> => {
    const normalized = path.startsWith('/') ? path : `/${path}`;
    const headers = buildHeaders(init.headers);
    if (init.body && !headers.has('content-type') && typeof init.body === 'string') {
      headers.set('content-type', 'application/json');
    }
    return fetchFn(`${basePath}${normalized}`, {
      ...init,
      headers,
    });
  };

  const requestJson = async <T = unknown>(path: string, init: RequestInit = {}): Promise<T> => {
    const res = await request(path, init);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = (data as { error?: string })?.error ?? `Request failed (${res.status})`;
      throw new Error(msg);
    }
    return data as T;
  };

  async function* streamSse<T = unknown>(
    path: string,
    body: unknown,
    signal?: AbortSignal,
  ): AsyncIterable<T> {
    const res = await request(path, {
      method: 'POST',
      body: JSON.stringify(body),
      signal,
    });

    if (!res.ok) {
      const errBody = await res.json().catch(() => ({}));
      throw new Error((errBody as { error?: string })?.error ?? `Stream request failed (${res.status})`);
    }

    if (!res.body) return;
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';

        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line.startsWith('data:')) continue;
          const payload = line.slice(5).trim();
          if (!payload || payload === '[DONE]') continue;
          try {
            yield JSON.parse(payload) as T;
          } catch {
            // Skip malformed SSE frame
          }
        }
      }
    } finally {
      reader.releaseLock();
    }
  }

  return {
    basePath,
    request,
    requestJson,
    streamSse,
    async listPages() {
      const res = await requestJson<{ pages: Page[] }>('/pages');
      return res.pages;
    },
    async createPage(input) {
      return requestJson<{ page: Page; pageLayers: PageLayers }>('/pages', {
        method: 'POST',
        body: JSON.stringify(input),
      });
    },
    async updatePage(id, patch) {
      const res = await requestJson<{ page: Page }>(`/pages/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      return res.page;
    },
    async deletePage(id) {
      await requestJson(`/pages/${encodeURIComponent(id)}`, { method: 'DELETE' });
    },
    async getPageLayers(pageId, published = false) {
      const res = await requestJson<{ pageLayers: PageLayers }>(
        `/pages/${encodeURIComponent(pageId)}/layers${published ? '?published=true' : ''}`,
      );
      return res.pageLayers;
    },
    async savePageLayers(pageId, layers) {
      const res = await requestJson<{ pageLayers: PageLayers }>(
        `/pages/${encodeURIComponent(pageId)}/layers`,
        {
          method: 'PUT',
          body: JSON.stringify({ layers }),
        },
      );
      return res.pageLayers;
    },
    async publishPage(pageId) {
      return requestJson<{ page: Page; pageLayers: PageLayers }>(
        `/pages/${encodeURIComponent(pageId)}/publish`,
        { method: 'POST' },
      );
    },
    async listComponents() {
      const res = await requestJson<{ components: Component[] }>('/components');
      return res.components;
    },
    async listStyles() {
      const res = await requestJson<{ styles: LayerStyle[] }>('/styles');
      return res.styles;
    },
  };
}
