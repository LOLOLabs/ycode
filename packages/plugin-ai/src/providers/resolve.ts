import type { YcodeRequestContext } from '@lololabs/ycode-core';
import type { AgentProvider, AiModelOption, AiPluginOptions } from '../types';
import { createAnthropicProvider } from './anthropic';
import { createGoogleProvider } from './google';
import { createOpenAiProvider } from './openai';

export const DEFAULT_AI_MODELS: AiModelOption[] = [
  { id: 'claude-sonnet-4-5', label: 'Claude Sonnet 4.5', provider: 'anthropic' },
  { id: 'gpt-4.1', label: 'GPT-4.1', provider: 'openai' },
  { id: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash', provider: 'google' },
  { id: 'grok-3', label: 'Grok 3', provider: 'xai' },
];

export function getAvailableModels(options?: AiPluginOptions): AiModelOption[] {
  const models = options?.models ?? DEFAULT_AI_MODELS;
  if (options?.resolveProvider) {
    return models;
  }

  return models.filter((m) => {
    if (m.provider === 'anthropic') {
      return Boolean(options?.providers?.anthropic?.apiKey || process.env.ANTHROPIC_API_KEY);
    }
    if (m.provider === 'openai') {
      return Boolean(options?.providers?.openai?.apiKey || process.env.OPENAI_API_KEY);
    }
    if (m.provider === 'google') {
      return Boolean(options?.providers?.google?.apiKey || process.env.GEMINI_API_KEY);
    }
    if (m.provider === 'xai') {
      return Boolean(options?.providers?.xai?.apiKey || process.env.XAI_API_KEY);
    }
    return false;
  });
}

export async function resolveAiProvider(
  options: AiPluginOptions | undefined,
  ctx: YcodeRequestContext,
  requestedModel?: string,
): Promise<{ provider: AgentProvider; model: string }> {
  if (options?.resolveProvider) {
    return options.resolveProvider(ctx, requestedModel);
  }

  const available = getAvailableModels(options);
  const chosen =
    (requestedModel && available.find((m) => m.id === requestedModel)) ||
    (options?.defaultModel && available.find((m) => m.id === options.defaultModel)) ||
    available[0];

  if (!chosen) {
    throw new Error(
      'No AI provider configured. Set ANTHROPIC_API_KEY / OPENAI_API_KEY / GEMINI_API_KEY / XAI_API_KEY or pass resolveProvider() to aiPlugin().',
    );
  }

  if (chosen.provider === 'anthropic') {
    const key = options?.providers?.anthropic?.apiKey ?? process.env.ANTHROPIC_API_KEY ?? '';
    return { provider: createAnthropicProvider(key), model: chosen.id };
  }
  if (chosen.provider === 'openai') {
    const key = options?.providers?.openai?.apiKey ?? process.env.OPENAI_API_KEY ?? '';
    return {
      provider: createOpenAiProvider(key, { baseURL: options?.providers?.openai?.baseURL }),
      model: chosen.id,
    };
  }
  if (chosen.provider === 'google') {
    const key = options?.providers?.google?.apiKey ?? process.env.GEMINI_API_KEY ?? '';
    return { provider: createGoogleProvider(key), model: chosen.id };
  }
  if (chosen.provider === 'xai') {
    const key = options?.providers?.xai?.apiKey ?? process.env.XAI_API_KEY ?? '';
    return {
      provider: createOpenAiProvider(key, { baseURL: 'https://api.x.ai/v1', id: 'xai' }),
      model: chosen.id,
    };
  }

  throw new Error(`Unsupported AI provider "${chosen.provider}".`);
}
