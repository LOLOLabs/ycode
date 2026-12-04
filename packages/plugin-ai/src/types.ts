import type {
  ComponentVariant,
  Layer,
  YcodeAgentToolDefinition,
  YcodeRequestContext,
} from '@lololabs/ycode-core';

export type AgentRole = 'user' | 'assistant';

export interface AgentTextBlock {
  type: 'text';
  text: string;
}

export interface AgentImageBlock {
  type: 'image';
  mediaType: string;
  data: string;
}

export interface AgentToolUseBlock {
  type: 'tool_use';
  id: string;
  name: string;
  input: Record<string, unknown>;
  thoughtSignature?: string;
}

export interface AgentToolResultBlock {
  type: 'tool_result';
  toolUseId: string;
  content: string;
  isError?: boolean;
}

export type AgentContentBlock =
  | AgentTextBlock
  | AgentImageBlock
  | AgentToolUseBlock
  | AgentToolResultBlock;

export interface AgentMessage {
  role: AgentRole;
  content: AgentContentBlock[];
}

export interface AgentUsage {
  inputTokens: number;
  outputTokens: number;
  cacheCreationInputTokens?: number;
  cacheReadInputTokens?: number;
}

export type ProviderStreamEvent =
  | { type: 'text_delta'; text: string }
  | { type: 'tool_use'; id: string; name: string; input: Record<string, unknown>; thoughtSignature?: string }
  | { type: 'message_stop'; stopReason: string | null; usage?: AgentUsage };

export interface ProviderStreamOptions {
  system: string;
  messages: AgentMessage[];
  tools: YcodeAgentToolDefinition[];
  model: string;
  maxTokens: number;
  signal?: AbortSignal;
}

export interface AgentProvider {
  readonly id: string;
  streamMessage(options: ProviderStreamOptions): AsyncIterable<ProviderStreamEvent>;
}

export type RuntimeEvent =
  | { type: 'text'; text: string }
  | { type: 'tool_call'; id: string; name: string; input: Record<string, unknown> }
  | { type: 'tool_result'; id: string; name: string; ok: boolean }
  | { type: 'usage'; inputTokens: number; outputTokens: number }
  | {
    type: 'page_changed';
    pageId: string;
    layerCount: number;
    layers: Layer[];
    layersBefore?: Layer[];
    generatedCss?: string;
  }
  | {
    type: 'component_changed';
    componentId: string;
    name: string;
    variants: ComponentVariant[];
  }
  | { type: 'done'; stopReason: string | null }
  | { type: 'error'; message: string };

export interface AiModelOption {
  id: string;
  label: string;
  provider: string;
}

export interface AiPluginOptions {
  providers?: {
    anthropic?: { apiKey?: string };
    openai?: { apiKey?: string; baseURL?: string };
    google?: { apiKey?: string };
    xai?: { apiKey?: string };
  };
  /** Custom resolver for multi-tenant BYOK, custom AI gateways, or mock/test providers */
  resolveProvider?: (
    ctx: YcodeRequestContext,
    requestedModel?: string,
  ) => Promise<{ provider: AgentProvider; model: string }> | { provider: AgentProvider; model: string };
  defaultModel?: string;
  models?: AiModelOption[];
  systemPrompt?: string;
  maxTurns?: number;
  maxRunMs?: number;
  maxTokens?: number;
}
