import type { YcodeRequestContext, YcodeServerInstance } from '@lololabs/ycode-core';
import { getAvailableModels } from '../providers/resolve';
import { runYcodeAgent } from '../runtime/run-agent';
import type { AgentContentBlock, AgentMessage, AgentProvider, AiPluginOptions } from '../types';

export interface RawChatMessage {
  role: 'user' | 'assistant';
  content: string | AgentContentBlock[];
}

export interface ChatRequestBody {
  messages?: RawChatMessage[];
  prompt?: string;
  pageId?: string | null;
  selectedLayerId?: string | null;
  selectedLayers?: Array<{ id: string; name?: string }>;
  layers?: unknown[];
  components?: unknown[];
  styles?: unknown[];
  colorVariables?: unknown[];
  model?: string;
}

export function normalizeMessages(raw?: RawChatMessage[], prompt?: string): AgentMessage[] {
  if (raw && raw.length > 0) {
    return raw.map((m) => ({
      role: m.role,
      content:
        typeof m.content === 'string'
          ? [{ type: 'text', text: m.content }]
          : m.content,
    }));
  }
  if (prompt) {
    return [{ role: 'user', content: [{ type: 'text', text: prompt }] }];
  }
  return [];
}

export function buildAgentSettingsPayload(options?: AiPluginOptions) {
  const models = getAvailableModels(options);
  const configured = models.length > 0 || Boolean(options?.resolveProvider);
  const enabledModels = models.map((m) => m.id);
  const providers: Record<
    string,
    { configured: boolean; source: string | null; scope: string | null; maskedKey: string | null }
  > = {
    anthropic: {
      configured: Boolean(options?.providers?.anthropic?.apiKey || process.env.ANTHROPIC_API_KEY),
      source: options?.providers?.anthropic?.apiKey || process.env.ANTHROPIC_API_KEY ? 'env' : null,
      scope: 'all',
      maskedKey: null,
    },
    openai: {
      configured: Boolean(options?.providers?.openai?.apiKey || process.env.OPENAI_API_KEY),
      source: options?.providers?.openai?.apiKey || process.env.OPENAI_API_KEY ? 'env' : null,
      scope: 'all',
      maskedKey: null,
    },
    google: {
      configured: Boolean(options?.providers?.google?.apiKey || process.env.GEMINI_API_KEY),
      source: options?.providers?.google?.apiKey || process.env.GEMINI_API_KEY ? 'env' : null,
      scope: 'all',
      maskedKey: null,
    },
    xai: {
      configured: Boolean(options?.providers?.xai?.apiKey || process.env.XAI_API_KEY),
      source: options?.providers?.xai?.apiKey || process.env.XAI_API_KEY ? 'env' : null,
      scope: 'all',
      maskedKey: null,
    },
  };

  return {
    configured,
    agentEnabled: true,
    providers,
    model: options?.defaultModel ?? enabledModels[0] ?? 'claude-sonnet-4-5',
    enabledModels,
  };
}

export function createAgentSseResponse(params: {
  server: YcodeServerInstance;
  provider: AgentProvider;
  model: string;
  messages: AgentMessage[];
  pageId?: string | null;
  selectedLayerId?: string | null;
  requestContext?: YcodeRequestContext;
  systemPrompt?: string;
  maxTurns?: number;
  maxRunMs?: number;
  maxTokens?: number;
  signal?: AbortSignal;
}): Response {
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      try {
        for await (const event of runYcodeAgent({
          server: params.server,
          provider: params.provider,
          model: params.model,
          messages: params.messages,
          pageId: params.pageId,
          selectedLayerId: params.selectedLayerId,
          requestContext: params.requestContext,
          systemPrompt: params.systemPrompt,
          maxTurns: params.maxTurns,
          maxRunMs: params.maxRunMs,
          maxTokens: params.maxTokens,
          signal: params.signal,
        })) {
          const outEvent =
            event.type === 'usage'
              ? {
                ...event,
                cacheWriteTokens: 0,
                cacheReadTokens: 0,
                costUsd: null,
              }
              : event;
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(outEvent)}\n\n`));
        }
      } catch (err) {
        const errEvent = {
          type: 'error',
          message: err instanceof Error ? err.message : 'Stream failed',
        };
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(errEvent)}\n\n`));
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache, no-transform',
      connection: 'keep-alive',
    },
  });
}
