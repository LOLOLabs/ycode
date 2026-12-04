import {
  createMemoryDataAdapter,
  createYcodeServer,
  defineYcodePlugin,
  type BlockPropField,
  type ColorVariable,
  type Component,
  type Layer,
  type LayerStyle,
  type YcodeBlockDefinition,
} from '@lololabs/ycode-core';
import { createMockProvider } from '../providers/mock';
import { getAvailableModels, resolveAiProvider } from '../providers/resolve';
import type { AiPluginOptions } from '../types';
import {
  buildAgentSettingsPayload,
  type ChatRequestBody,
  createAgentSseResponse,
  normalizeMessages,
} from './helpers';

export interface AiHandlerConfigComponent {
  label?: string;
  description?: string;
  category?: string;
  defaultProps?: Record<string, unknown>;
  defaultClasses?: string;
  allowChildren?: boolean;
  fields?: Record<
    string,
    {
      type: string;
      label?: string;
      defaultValue?: unknown;
      description?: string;
      options?: Array<{ label: string; value: string | number | boolean }>;
    }
  >;
  propsSchema?: Record<string, BlockPropField>;
}

export interface CreateYcodeAiHandlerOptions extends AiPluginOptions {
  /** Puck-style component config (`ycodeConfig`) so the AI Agent knows your registered custom blocks and their fields */
  config?: {
    components?: Record<string, AiHandlerConfigComponent>;
  };
  /** Optional business/site context injected into the AI system prompt */
  context?: string;
  /** When true and no API key / resolver is present, responds with a helpful demo preview response instead of throwing */
  allowMockFallback?: boolean;
}

function configComponentsToBlockDefinitions(
  components?: Record<string, AiHandlerConfigComponent>,
): YcodeBlockDefinition[] {
  if (!components) return [];

  return Object.entries(components).map(([type, comp]) => {
    const propsSchema: Record<string, BlockPropField> = comp.propsSchema
      ? { ...comp.propsSchema }
      : {};

    if (!comp.propsSchema && comp.fields) {
      for (const [key, field] of Object.entries(comp.fields)) {
        propsSchema[key] = {
          type: (field.type === 'custom' ? 'json' : field.type) as BlockPropField['type'],
          label: field.label ?? key,
          defaultValue: field.defaultValue,
          description: field.description,
          options: field.options?.map((o) => ({ label: o.label, value: String(o.value) })),
        };
      }
    }

    return {
      type,
      label: comp.label ?? type,
      description: comp.description,
      category: comp.category ?? 'Components',
      defaultProps: comp.defaultProps,
      defaultClasses: comp.defaultClasses,
      allowChildren: comp.allowChildren,
      propsSchema: Object.keys(propsSchema).length > 0 ? propsSchema : undefined,
    };
  });
}

function composeSystemPrompt(options?: CreateYcodeAiHandlerOptions): string | undefined {
  const sections: string[] = [];
  if (options?.context?.trim()) {
    sections.push(`Application context:\n${options.context.trim()}`);
  }
  if (options?.systemPrompt?.trim()) {
    sections.push(options.systemPrompt.trim());
  }
  return sections.length > 0 ? sections.join('\n\n') : undefined;
}

/**
 * Creates a stateless Web Fetch handler for Puck-style AI page generation (`POST /api/ycode-ai`, `GET /api/ycode-ai`).
 * Receives `{ messages, pageId, layers, selectedLayers }` in the request, executes `@lololabs/ycode-plugin-ai` against
 * an isolated per-request in-memory page tree, and streams SSE (`text`, `tool_call`, `tool_result`, `page_changed`, `done`).
 */
export function createYcodeAiHandler(
  options?: CreateYcodeAiHandlerOptions,
): (request: Request) => Promise<Response> {
  const registeredBlocks = configComponentsToBlockDefinitions(options?.config?.components);

  return async function handleYcodeAiRequest(request: Request): Promise<Response> {
    if (request.method === 'GET') {
      const payload = buildAgentSettingsPayload(options);
      if (options?.allowMockFallback && !payload.configured) {
        payload.configured = true;
        payload.enabledModels = ['mock-demo'];
        payload.model = 'mock-demo';
      }
      return new Response(JSON.stringify({ data: payload }), {
        headers: { 'content-type': 'application/json; charset=utf-8' },
      });
    }

    if (request.method !== 'POST') {
      return new Response(JSON.stringify({ error: `Method not allowed: ${request.method}` }), {
        status: 405,
        headers: { 'content-type': 'application/json; charset=utf-8' },
      });
    }

    let body: ChatRequestBody;
    try {
      body = (await request.json()) as ChatRequestBody;
    } catch {
      return new Response(JSON.stringify({ error: 'Invalid JSON request body' }), {
        status: 400,
        headers: { 'content-type': 'application/json; charset=utf-8' },
      });
    }

    const messages = normalizeMessages(body.messages, body.prompt);
    if (messages.length === 0) {
      return new Response(JSON.stringify({ error: 'messages or prompt is required' }), {
        status: 400,
        headers: { 'content-type': 'application/json; charset=utf-8' },
      });
    }

    const requestedPageId = body.pageId || 'page_home';
    const initialLayers = Array.isArray(body.layers) ? (body.layers as Layer[]) : undefined;
    const dataAdapter = createMemoryDataAdapter();
    let pageId = requestedPageId;
    if (initialLayers) {
      const existing = await dataAdapter.getPage(requestedPageId, {});
      if (!existing) {
        const created = await dataAdapter.createPage(
          { name: 'Page', slug: '/', layers: initialLayers },
          {},
        );
        pageId = created.id;
      } else {
        await dataAdapter.savePageLayers(requestedPageId, initialLayers, { published: false }, {});
      }
    }
    if (Array.isArray(body.components)) {
      for (const comp of body.components) {
        await dataAdapter.saveComponent(comp as Component, {});
      }
    }
    if (Array.isArray(body.styles)) {
      for (const style of body.styles) {
        await dataAdapter.saveStyle(style as LayerStyle, {});
      }
    }
    if (Array.isArray(body.colorVariables)) {
      for (const cv of body.colorVariables) {
        await dataAdapter.saveColorVariable(cv as ColorVariable, {});
      }
    }

    const hostConfigPlugin = defineYcodePlugin({
      id: 'host-config',
      name: 'Host Config Components',
      blocks: registeredBlocks,
    });

    const server = createYcodeServer({
      dataAdapter,
      plugins: [hostConfigPlugin],
    });

    let provider;
    let model: string;

    const hasConfiguredProvider =
      Boolean(options?.resolveProvider) || getAvailableModels(options).length > 0;

    if (!hasConfiguredProvider && options?.allowMockFallback) {
      provider = createMockProvider([
        [
          {
            type: 'text_delta',
            text:
              'AI handler is wired up! Set ANTHROPIC_API_KEY, OPENAI_API_KEY, GEMINI_API_KEY, or XAI_API_KEY in `.env.local` to enable live AI editing.',
          },
          {
            type: 'message_stop',
            stopReason: 'end_turn',
            usage: { inputTokens: 10, outputTokens: 25 },
          },
        ],
      ]);
      model = 'mock-demo';
    } else {
      const resolved = await resolveAiProvider(options, { headers: request.headers }, body.model);
      provider = resolved.provider;
      model = resolved.model;
    }

    const selectedLayerId = body.selectedLayerId ?? body.selectedLayers?.[0]?.id ?? null;

    return createAgentSseResponse({
      server,
      provider,
      model,
      messages,
      pageId,
      selectedLayerId,
      requestContext: { headers: request.headers, signal: request.signal },
      systemPrompt: composeSystemPrompt(options),
      maxTurns: options?.maxTurns,
      maxRunMs: options?.maxRunMs,
      maxTokens: options?.maxTokens,
      signal: request.signal,
    });
  };
}
