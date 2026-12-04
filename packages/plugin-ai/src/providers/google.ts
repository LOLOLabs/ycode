import { z } from 'zod';
import type { YcodeAgentToolDefinition } from '@lololabs/ycode-core';
import type {
  AgentMessage,
  AgentProvider,
  ProviderStreamEvent,
  ProviderStreamOptions,
} from '../types';

function toGeminiFunctionDeclarations(tools: YcodeAgentToolDefinition[]) {
  return tools.map((tool) => {
    const schema = z.toJSONSchema(z.object(tool.inputSchema)) as Record<string, unknown>;
    delete schema.$schema;
    return {
      name: tool.name,
      description: tool.description,
      parametersJsonSchema: schema,
    };
  });
}

function toGeminiContents(messages: AgentMessage[]) {
  const contents: Array<{ role: string; parts: Array<Record<string, unknown>> }> = [];
  const toolNameById = new Map<string, string>();

  for (const message of messages) {
    const parts: Array<Record<string, unknown>> = [];
    for (const block of message.content) {
      if (block.type === 'text') {
        parts.push({ text: block.text });
      } else if (block.type === 'image') {
        parts.push({ inlineData: { mimeType: block.mediaType, data: block.data } });
      } else if (block.type === 'tool_use') {
        toolNameById.set(block.id, block.name);
        parts.push({
          functionCall: { name: block.name, args: block.input },
          ...(block.thoughtSignature ? { thoughtSignature: block.thoughtSignature } : {}),
        });
      } else if (block.type === 'tool_result') {
        parts.push({
          functionResponse: {
            name: toolNameById.get(block.toolUseId) ?? 'unknown_tool',
            response: block.isError ? { error: block.content } : { output: block.content },
          },
        });
      }
    }
    if (parts.length > 0) {
      contents.push({
        role: message.role === 'assistant' ? 'model' : 'user',
        parts,
      });
    }
  }

  return contents;
}

export function createGoogleProvider(apiKey: string): AgentProvider {
  return {
    id: 'google',
    async *streamMessage(options: ProviderStreamOptions): AsyncIterable<ProviderStreamEvent> {
      const pkgName = '@google/genai';
      const { GoogleGenAI } = await import(/* webpackIgnore: true */ pkgName);
      const client = new GoogleGenAI({ apiKey });

      const stream = await client.models.generateContentStream({
        model: options.model,
        contents: toGeminiContents(options.messages) as never,
        config: {
          systemInstruction: options.system,
          maxOutputTokens: options.maxTokens,
          tools: [{ functionDeclarations: toGeminiFunctionDeclarations(options.tools) }],
          abortSignal: options.signal,
        },
      });

      let stopReason: string | null = null;
      let counter = 0;
      let inputTokens = 0;
      let outputTokens = 0;

      for await (const chunk of stream) {
        if (chunk.usageMetadata) {
          inputTokens = chunk.usageMetadata.promptTokenCount ?? inputTokens;
          outputTokens = chunk.usageMetadata.candidatesTokenCount ?? outputTokens;
        }
        const candidate = chunk.candidates?.[0];
        if (!candidate) continue;

        for (const part of candidate.content?.parts ?? []) {
          if (part.text && !(part as { thought?: boolean }).thought) {
            yield { type: 'text_delta', text: part.text };
          }
          if (part.functionCall?.name) {
            counter += 1;
            yield {
              type: 'tool_use',
              id: part.functionCall.id ?? `gemini_call_${Date.now()}_${counter}`,
              name: part.functionCall.name,
              input: (part.functionCall.args ?? {}) as Record<string, unknown>,
              thoughtSignature: (part as { thoughtSignature?: string }).thoughtSignature,
            };
          }
        }

        if (candidate.finishReason) {
          stopReason = candidate.finishReason;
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
