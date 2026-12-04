import { z } from 'zod';
import type { YcodeAgentToolDefinition } from '@lololabs/ycode-core';
import type {
  AgentContentBlock,
  AgentMessage,
  AgentProvider,
  ProviderStreamEvent,
  ProviderStreamOptions,
} from '../types';

function toOpenAiTools(tools: YcodeAgentToolDefinition[]) {
  return tools.map((tool) => {
    const schema = z.toJSONSchema(z.object(tool.inputSchema)) as Record<string, unknown>;
    delete schema.$schema;
    return {
      type: 'function' as const,
      function: {
        name: tool.name,
        description: tool.description,
        parameters: schema,
      },
    };
  });
}

function toOpenAiMessages(messages: AgentMessage[]) {
  const out: Array<Record<string, unknown>> = [];

  for (const message of messages) {
    if (message.role === 'assistant') {
      const text = message.content
        .filter((b): b is Extract<AgentContentBlock, { type: 'text' }> => b.type === 'text')
        .map((b) => b.text)
        .join('');
      const toolCalls = message.content
        .filter((b): b is Extract<AgentContentBlock, { type: 'tool_use' }> => b.type === 'tool_use')
        .map((b) => ({
          id: b.id,
          type: 'function',
          function: { name: b.name, arguments: JSON.stringify(b.input) },
        }));

      out.push({
        role: 'assistant',
        content: text || null,
        ...(toolCalls.length > 0 ? { tool_calls: toolCalls } : {}),
      });
      continue;
    }

    const parts: Array<Record<string, unknown>> = [];
    for (const block of message.content) {
      if (block.type === 'tool_result') {
        out.push({
          role: 'tool',
          tool_call_id: block.toolUseId,
          content: block.isError ? `Error: ${block.content}` : block.content,
        });
      } else if (block.type === 'text') {
        parts.push({ type: 'text', text: block.text });
      } else if (block.type === 'image') {
        parts.push({
          type: 'image_url',
          image_url: { url: `data:${block.mediaType};base64,${block.data}` },
        });
      }
    }
    if (parts.length > 0) {
      out.push({ role: 'user', content: parts });
    }
  }

  return out;
}

export function createOpenAiProvider(
  apiKey: string,
  opts?: { baseURL?: string; id?: string },
): AgentProvider {
  return {
    id: opts?.id ?? 'openai',
    async *streamMessage(options: ProviderStreamOptions): AsyncIterable<ProviderStreamEvent> {
      const pkgName = 'openai';
      const { default: OpenAI } = await import(/* webpackIgnore: true */ pkgName);
      const client = new OpenAI({
        apiKey,
        baseURL: opts?.baseURL,
        maxRetries: 2,
      });

      const stream = await client.chat.completions.create(
        {
          model: options.model,
          max_completion_tokens: options.maxTokens,
          messages: [
            { role: 'system', content: options.system },
            ...toOpenAiMessages(options.messages),
          ] as never,
          tools: toOpenAiTools(options.tools),
          stream: true,
          stream_options: { include_usage: true },
        },
        { signal: options.signal },
      );

      const toolCalls = new Map<number, { id: string; name: string; json: string }>();
      let stopReason: string | null = null;
      let inputTokens = 0;
      let outputTokens = 0;

      for await (const chunk of stream) {
        if (chunk.usage) {
          inputTokens = chunk.usage.prompt_tokens ?? 0;
          outputTokens = chunk.usage.completion_tokens ?? 0;
        }
        const choice = chunk.choices[0];
        if (!choice) continue;

        if (choice.delta?.content) {
          yield { type: 'text_delta', text: choice.delta.content };
        }

        for (const delta of choice.delta?.tool_calls ?? []) {
          const existing = toolCalls.get(delta.index);
          if (existing) {
            existing.json += delta.function?.arguments ?? '';
          } else {
            toolCalls.set(delta.index, {
              id: delta.id ?? `call_${delta.index}_${Date.now()}`,
              name: delta.function?.name ?? '',
              json: delta.function?.arguments ?? '',
            });
          }
        }

        if (choice.finish_reason) {
          stopReason = choice.finish_reason;
        }
      }

      for (const [, call] of [...toolCalls.entries()].sort(([a], [b]) => a - b)) {
        let input: Record<string, unknown> = {};
        try {
          input = call.json.trim() ? (JSON.parse(call.json) as Record<string, unknown>) : {};
        } catch {
          input = {};
        }
        yield { type: 'tool_use', id: call.id, name: call.name, input };
      }

      yield {
        type: 'message_stop',
        stopReason,
        usage: { inputTokens, outputTokens },
      };
    },
  };
}
