import { z } from 'zod';
import type { YcodeAgentToolDefinition } from '@lololabs/ycode-core';
import type {
  AgentContentBlock,
  AgentMessage,
  AgentProvider,
  ProviderStreamEvent,
  ProviderStreamOptions,
} from '../types';

function toAnthropicTools(tools: YcodeAgentToolDefinition[]) {
  return tools.map((tool) => {
    const schema = z.toJSONSchema(z.object(tool.inputSchema)) as Record<string, unknown>;
    delete schema.$schema;
    return {
      name: tool.name,
      description: tool.description,
      input_schema: schema,
    };
  });
}

function toAnthropicMessages(messages: AgentMessage[]) {
  return messages.map((msg) => ({
    role: msg.role,
    content: msg.content.map((block: AgentContentBlock) => {
      if (block.type === 'text') return { type: 'text' as const, text: block.text };
      if (block.type === 'image') {
        return {
          type: 'image' as const,
          source: {
            type: 'base64' as const,
            media_type: block.mediaType as 'image/png' | 'image/jpeg' | 'image/webp' | 'image/gif',
            data: block.data,
          },
        };
      }
      if (block.type === 'tool_use') {
        return {
          type: 'tool_use' as const,
          id: block.id,
          name: block.name,
          input: block.input,
        };
      }
      return {
        type: 'tool_result' as const,
        tool_use_id: block.toolUseId,
        content: block.content,
        is_error: block.isError,
      };
    }),
  }));
}

export function createAnthropicProvider(apiKey: string): AgentProvider {
  return {
    id: 'anthropic',
    async *streamMessage(options: ProviderStreamOptions): AsyncIterable<ProviderStreamEvent> {
      const pkgName = '@anthropic-ai/sdk';
      const { default: Anthropic } = await import(/* webpackIgnore: true */ pkgName);
      const client = new Anthropic({ apiKey, maxRetries: 2 });

      const stream = client.messages.stream(
        {
          model: options.model,
          max_tokens: options.maxTokens,
          system: options.system,
          tools: toAnthropicTools(options.tools) as never,
          messages: toAnthropicMessages(options.messages) as never,
        },
        { signal: options.signal },
      );

      const toolBlocks = new Map<number, { id: string; name: string; json: string }>();
      let stopReason: string | null = null;
      let inputTokens = 0;
      let outputTokens = 0;

      for await (const event of stream) {
        if (event.type === 'message_start') {
          inputTokens = event.message.usage?.input_tokens ?? 0;
        } else if (event.type === 'content_block_start') {
          if (event.content_block.type === 'tool_use') {
            toolBlocks.set(event.index, {
              id: event.content_block.id,
              name: event.content_block.name,
              json: '',
            });
          }
        } else if (event.type === 'content_block_delta') {
          if (event.delta.type === 'text_delta') {
            yield { type: 'text_delta', text: event.delta.text };
          } else if (event.delta.type === 'input_json_delta') {
            const tb = toolBlocks.get(event.index);
            if (tb) tb.json += event.delta.partial_json;
          }
        } else if (event.type === 'content_block_stop') {
          const tb = toolBlocks.get(event.index);
          if (tb) {
            toolBlocks.delete(event.index);
            let input: Record<string, unknown> = {};
            try {
              input = tb.json.trim() ? (JSON.parse(tb.json) as Record<string, unknown>) : {};
            } catch {
              input = {};
            }
            yield { type: 'tool_use', id: tb.id, name: tb.name, input };
          }
        } else if (event.type === 'message_delta') {
          stopReason = event.delta.stop_reason ?? stopReason;
          outputTokens = event.usage?.output_tokens ?? outputTokens;
        }
      }

      yield {
        type: 'message_stop',
        stopReason,
        usage: { inputTokens, outputTokens },
      };
    },
  };
}
