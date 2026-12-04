import { z } from 'zod';
import { cloneLayerTree, flattenLayers } from '@lololabs/ycode-core';
import type {
  Component,
  DataAdapter,
  Layer,
  YcodeAgentToolDefinition,
  YcodePluginServerContext,
  YcodeRequestContext,
  YcodeServerInstance,
} from '@lololabs/ycode-core';
import type {
  AgentContentBlock,
  AgentMessage,
  AgentProvider,
  AgentToolUseBlock,
  RuntimeEvent,
} from '../types';
import { pickCreativeSeeds } from '../prompts/creative-seeds';
import { SDK_SYSTEM_INSTRUCTIONS } from '../prompts/system-prompt';
import { CORE_AGENT_TOOLS } from '../tools/core-tools';

export interface RunYcodeAgentOptions {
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
}

const DEFAULT_MAX_TURNS = 20;
const DEFAULT_MAX_RUN_MS = 180_000;
const DEFAULT_MAX_TOKENS = 12288;

async function buildSystemPrompt(
  server: YcodeServerInstance,
  ctx: YcodePluginServerContext,
  opts: { pageId?: string | null; selectedLayerId?: string | null; customPrompt?: string },
): Promise<string> {
  const parts: string[] = [SDK_SYSTEM_INSTRUCTIONS];

  if (opts.pageId) {
    parts.push(`Active pageId in editor: "${opts.pageId}".`);
  }
  if (opts.selectedLayerId) {
    parts.push(`Currently selected layerId in editor: "${opts.selectedLayerId}".`);
  }

  const [colorVariables, layerStyles, components] = await Promise.all([
    server.dataAdapter.listColorVariables(ctx.requestContext),
    server.dataAdapter.listStyles(ctx.requestContext),
    server.dataAdapter.listComponents(ctx.requestContext),
  ]);

  const hasDesignSystem =
    colorVariables.length > 0 || layerStyles.length > 0 || components.length > 0;

  if (hasDesignSystem) {
    const tokensSummary: string[] = ['Existing site design system tokens (REUSE these for consistency):'];
    if (colorVariables.length > 0) {
      tokensSummary.push(
        `Color variables: ${colorVariables.map((c) => `${c.name} (${c.value}, var(--${c.id}))`).join(', ')}`,
      );
    }
    if (layerStyles.length > 0) {
      tokensSummary.push(
        `Shared styles: ${layerStyles.map((s) => `${s.name} (id: ${s.id})`).join(', ')}`,
      );
    }
    if (components.length > 0) {
      tokensSummary.push(
        `Master components: ${components.map((c) => `${c.name} (id: ${c.id}, variants: ${(c.variants ?? []).map((v) => v.name).join('/')})`).join(', ')}`,
      );
    }
    parts.push(tokensSummary.join('\n'));
  } else {
    const seeds = pickCreativeSeeds(3);
    parts.push(
      `Creative direction seeds (if building from scratch on a blank page, call design_brief first — adopt, adapt, or intentionally diverge from one of these):\n${seeds.map((s) => `- ${s}`).join('\n')}`,
    );
  }

  const blocks = server.getRegisteredBlocks();
  if (blocks.length > 0) {
    const blockCatalog = blocks
      .map((b) => `- "${b.type}" (${b.label}): ${b.description ?? 'Custom block'}`)
      .join('\n');
    parts.push(`Registered custom host blocks (insertable via add_custom_block):\n${blockCatalog}`);
  }

  const pluginPrompts = await server.getAgentPrompts(ctx);
  for (const p of pluginPrompts) {
    parts.push(p);
  }

  if (opts.customPrompt) {
    parts.push(opts.customPrompt);
  }

  return parts.join('\n\n');
}

export async function* runYcodeAgent(
  options: RunYcodeAgentOptions,
): AsyncIterable<RuntimeEvent> {
  const runController = new AbortController();
  const maxRunMs = options.maxRunMs ?? DEFAULT_MAX_RUN_MS;
  const deadline = setTimeout(() => runController.abort(), maxRunMs);

  try {
    const signal = options.signal
      ? AbortSignal.any([options.signal, runController.signal])
      : runController.signal;

    const requestContext = options.requestContext ?? {};
    const layersBeforeByPage = new Map<string, Layer[]>();
    const mutatedPageIds = new Set<string>();
    const mutatedComponents = new Map<string, Component>();

    // Wrap dataAdapter so ANY tool (core or 3rd-party plugin) automatically records
    // pre-turn snapshots for `page_changed` / `component_changed` events and one-click AI Undo.
    const baseAdapter = options.server.dataAdapter;
    const trackedAdapter: DataAdapter = {
      ...baseAdapter,
      async savePageLayers(pageId, layers, saveOpts, ctx) {
        if (!layersBeforeByPage.has(pageId)) {
          const prev = await baseAdapter.getPageLayers(pageId, { published: false }, ctx);
          layersBeforeByPage.set(pageId, cloneLayerTree(prev?.layers ?? []));
        }
        mutatedPageIds.add(pageId);
        return baseAdapter.savePageLayers(pageId, layers, saveOpts, ctx);
      },
      async saveComponent(component, ctx) {
        const saved = await baseAdapter.saveComponent(component, ctx);
        mutatedComponents.set(saved.id, saved);
        return saved;
      },
    };

    const pluginCtx: YcodePluginServerContext = {
      server: {
        ...options.server,
        dataAdapter: trackedAdapter,
      },
      dataAdapter: trackedAdapter,
      storageAdapter: options.server.storageAdapter,
      requestContext,
      pluginId: 'ai-agent',
    };

    // Merge core tools + dynamically discovered tools from installed plugins
    const toolMap = new Map<string, YcodeAgentToolDefinition>();
    for (const tool of CORE_AGENT_TOOLS) {
      toolMap.set(tool.name, tool);
    }
    for (const tool of options.server.getAllAgentTools()) {
      toolMap.set(tool.name, tool);
    }
    const tools = Array.from(toolMap.values());

    const system = await buildSystemPrompt(options.server, pluginCtx, {
      pageId: options.pageId,
      selectedLayerId: options.selectedLayerId,
      customPrompt: options.systemPrompt,
    });

    const conversation: AgentMessage[] = structuredClone(options.messages);
    const maxTurns = options.maxTurns ?? DEFAULT_MAX_TURNS;
    const maxTokens = options.maxTokens ?? DEFAULT_MAX_TOKENS;

    let lastStopReason: string | null = null;

    for (let turn = 0; turn < maxTurns; turn++) {
      if (signal.aborted) {
        yield { type: 'error', message: 'Agent run aborted.' };
        return;
      }

      const assistantBlocks: AgentContentBlock[] = [];
      const pendingToolUses: AgentToolUseBlock[] = [];
      let textBuf = '';

      for await (const event of options.provider.streamMessage({
        system,
        messages: conversation,
        tools,
        model: options.model,
        maxTokens,
        signal,
      })) {
        if (event.type === 'text_delta') {
          textBuf += event.text;
          yield { type: 'text', text: event.text };
        } else if (event.type === 'tool_use') {
          if (textBuf) {
            assistantBlocks.push({ type: 'text', text: textBuf });
            textBuf = '';
          }
          const block: AgentToolUseBlock = {
            type: 'tool_use',
            id: event.id,
            name: event.name,
            input: event.input,
            thoughtSignature: event.thoughtSignature,
          };
          assistantBlocks.push(block);
          pendingToolUses.push(block);
          yield { type: 'tool_call', id: event.id, name: event.name, input: event.input };
        } else if (event.type === 'message_stop') {
          lastStopReason = event.stopReason;
          if (event.usage) {
            yield {
              type: 'usage',
              inputTokens: event.usage.inputTokens,
              outputTokens: event.usage.outputTokens,
            };
          }
        }
      }

      if (textBuf) {
        assistantBlocks.push({ type: 'text', text: textBuf });
      }
      if (assistantBlocks.length > 0) {
        conversation.push({ role: 'assistant', content: assistantBlocks });
      }

      if (pendingToolUses.length === 0) {
        break;
      }

      const resultBlocks: AgentContentBlock[] = [];
      for (const call of pendingToolUses) {
        const tool = toolMap.get(call.name);
        if (!tool) {
          const msg = `Unknown tool "${call.name}".`;
          resultBlocks.push({ type: 'tool_result', toolUseId: call.id, content: msg, isError: true });
          yield { type: 'tool_result', id: call.id, name: call.name, ok: false };
          continue;
        }

        try {
          const parsed = z.object(tool.inputSchema).parse(call.input ?? {});
          const res = await tool.execute(parsed, pluginCtx);
          const contentText = res.content.map((c) => c.text ?? JSON.stringify(c)).join('\n');
          resultBlocks.push({
            type: 'tool_result',
            toolUseId: call.id,
            content: contentText,
            isError: res.isError,
          });
          yield { type: 'tool_result', id: call.id, name: call.name, ok: !res.isError };
        } catch (err) {
          const errMsg = err instanceof Error ? err.message : 'Tool execution failed';
          resultBlocks.push({
            type: 'tool_result',
            toolUseId: call.id,
            content: errMsg,
            isError: true,
          });
          yield { type: 'tool_result', id: call.id, name: call.name, ok: false };
        }
      }

      conversation.push({ role: 'user', content: resultBlocks });
    }

    for (const pageId of mutatedPageIds) {
      const latest = await baseAdapter.getPageLayers(pageId, { published: false }, requestContext);
      if (!latest) continue;
      const generatedCss = options.server.compileCss
        ? await options.server.compileCss(latest.layers)
        : latest.generated_css;
      if (generatedCss && generatedCss !== latest.generated_css) {
        await baseAdapter.savePageLayers(
          pageId,
          latest.layers,
          { generatedCss, published: false },
          requestContext,
        );
      }
      yield {
        type: 'page_changed',
        pageId,
        layerCount: flattenLayers(latest.layers).length,
        layers: latest.layers,
        layersBefore: layersBeforeByPage.get(pageId),
        generatedCss,
      };
    }

    for (const component of mutatedComponents.values()) {
      yield {
        type: 'component_changed',
        componentId: component.id,
        name: component.name,
        variants: component.variants ?? [
          { id: 'default', name: 'Default', layers: component.layers },
        ],
      };
    }

    yield { type: 'done', stopReason: lastStopReason };
  } catch (error) {
    yield {
      type: 'error',
      message: error instanceof Error ? error.message : 'Agent run failed',
    };
  } finally {
    clearTimeout(deadline);
  }
}
