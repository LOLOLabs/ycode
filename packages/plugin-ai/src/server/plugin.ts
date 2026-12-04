import { defineYcodePlugin } from '@lololabs/ycode-core';
import type { YcodePlugin, YcodeServerInstance } from '@lololabs/ycode-core';
import { getAvailableModels, resolveAiProvider } from '../providers/resolve';
import { CORE_AGENT_TOOLS } from '../tools/core-tools';
import type { AiPluginOptions } from '../types';
import {
  buildAgentSettingsPayload,
  type ChatRequestBody,
  createAgentSseResponse,
  normalizeMessages,
} from './helpers';

interface StoredChatSession {
  id: string;
  title: string;
  messages: unknown[];
  updatedAt: number;
}

export function aiServerPlugin(options?: AiPluginOptions): YcodePlugin<AiPluginOptions> {
  return defineYcodePlugin({
    id: 'ai-agent',
    name: 'AI Agent',
    version: '0.1.0',
    description: 'Plugin-aware AI Agent for building and editing Ycode pages',
    options,
    server: {
      routes: [
        {
          method: 'GET',
          path: '/ai/status',
          mountAtRoot: true,
          handler: async ({ context }) => {
            const models = getAvailableModels(options);
            const pluginToolCount = context.server.getAllAgentTools().length;
            const totalTools = CORE_AGENT_TOOLS.length + pluginToolCount;
            return new Response(
              JSON.stringify({
                configured: models.length > 0 || Boolean(options?.resolveProvider),
                models,
                toolCount: totalTools,
              }),
              { headers: { 'content-type': 'application/json; charset=utf-8' } },
            );
          },
        },
        {
          method: 'GET',
          path: '/settings/agent',
          mountAtRoot: true,
          handler: async () => {
            return new Response(
              JSON.stringify({ data: buildAgentSettingsPayload(options) }),
              { headers: { 'content-type': 'application/json; charset=utf-8' } },
            );
          },
        },
        {
          method: 'GET',
          path: '/ai/chats',
          mountAtRoot: true,
          handler: async ({ context }) => {
            const chats =
              (await context.dataAdapter.getPluginState<StoredChatSession[]>(
                'ai-agent',
                'chats',
                context.requestContext,
              )) ?? [];
            return new Response(
              JSON.stringify({
                data: chats.map((c) => ({ id: c.id, title: c.title, updatedAt: c.updatedAt })),
              }),
              { headers: { 'content-type': 'application/json; charset=utf-8' } },
            );
          },
        },
        {
          method: 'POST',
          path: '/ai/chats',
          mountAtRoot: true,
          handler: async ({ json, context }) => {
            const body = await json<StoredChatSession>();
            const chats =
              (await context.dataAdapter.getPluginState<StoredChatSession[]>(
                'ai-agent',
                'chats',
                context.requestContext,
              )) ?? [];
            const next = [
              body,
              ...chats.filter((c) => c.id !== body.id),
            ];
            await context.dataAdapter.setPluginState(
              'ai-agent',
              'chats',
              next,
              context.requestContext,
            );
            return new Response(JSON.stringify({ data: body }), {
              status: 201,
              headers: { 'content-type': 'application/json; charset=utf-8' },
            });
          },
        },
        {
          method: 'GET',
          path: '/ai/chats/:id',
          mountAtRoot: true,
          handler: async ({ params, context }) => {
            const chats =
              (await context.dataAdapter.getPluginState<StoredChatSession[]>(
                'ai-agent',
                'chats',
                context.requestContext,
              )) ?? [];
            const found = chats.find((c) => c.id === params.id);
            if (!found) {
              return new Response(JSON.stringify({ error: 'Chat not found' }), {
                status: 404,
                headers: { 'content-type': 'application/json; charset=utf-8' },
              });
            }
            return new Response(JSON.stringify({ data: found }), {
              headers: { 'content-type': 'application/json; charset=utf-8' },
            });
          },
        },
        {
          method: 'PUT',
          path: '/ai/chats/:id',
          mountAtRoot: true,
          handler: async ({ params, json, context }) => {
            const body = await json<Partial<StoredChatSession>>();
            const chats =
              (await context.dataAdapter.getPluginState<StoredChatSession[]>(
                'ai-agent',
                'chats',
                context.requestContext,
              )) ?? [];
            const existing = chats.find((c) => c.id === params.id);
            const updated: StoredChatSession = {
              id: params.id,
              title: body.title ?? existing?.title ?? 'New Chat',
              messages: body.messages ?? existing?.messages ?? [],
              updatedAt: body.updatedAt ?? Date.now(),
            };
            const next = [updated, ...chats.filter((c) => c.id !== params.id)];
            await context.dataAdapter.setPluginState(
              'ai-agent',
              'chats',
              next,
              context.requestContext,
            );
            return new Response(JSON.stringify({ data: updated }), {
              headers: { 'content-type': 'application/json; charset=utf-8' },
            });
          },
        },
        {
          method: 'DELETE',
          path: '/ai/chats/:id',
          mountAtRoot: true,
          handler: async ({ params, context }) => {
            const chats =
              (await context.dataAdapter.getPluginState<StoredChatSession[]>(
                'ai-agent',
                'chats',
                context.requestContext,
              )) ?? [];
            await context.dataAdapter.setPluginState(
              'ai-agent',
              'chats',
              chats.filter((c) => c.id !== params.id),
              context.requestContext,
            );
            return new Response(JSON.stringify({ data: null }), {
              headers: { 'content-type': 'application/json; charset=utf-8' },
            });
          },
        },
        {
          method: 'POST',
          path: '/ai/chat',
          mountAtRoot: true,
          handler: async ({ json, context, request }) => {
            const body = await json<ChatRequestBody>();
            const messages = normalizeMessages(body.messages, body.prompt);

            if (messages.length === 0) {
              return new Response(JSON.stringify({ error: 'messages or prompt is required' }), {
                status: 400,
                headers: { 'content-type': 'application/json; charset=utf-8' },
              });
            }

            const { provider, model } = await resolveAiProvider(
              options,
              context.requestContext,
              body.model,
            );

            const server = context.server as YcodeServerInstance;
            const selectedLayerId = body.selectedLayerId ?? body.selectedLayers?.[0]?.id ?? null;

            return createAgentSseResponse({
              server,
              provider,
              model,
              messages,
              pageId: body.pageId,
              selectedLayerId,
              requestContext: context.requestContext,
              systemPrompt: options?.systemPrompt,
              maxTurns: options?.maxTurns,
              maxRunMs: options?.maxRunMs,
              maxTokens: options?.maxTokens,
              signal: request.signal,
            });
          },
        },
      ],
    },
  });
}
