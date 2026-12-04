import { defineYcodeReactPlugin } from '@lololabs/ycode-react';
import type { YcodeReactPlugin } from '@lololabs/ycode-react';
import { aiClientPlugin } from './client/plugin';
import { aiServerPlugin } from './server/plugin';
import type { AiPluginOptions } from './types';

/**
 * Full-stack Ycode AI Agent plugin (client chat sidebar + server SSE runtime).
 */
export function aiPlugin(options?: AiPluginOptions): YcodeReactPlugin<AiPluginOptions> {
  const client = aiClientPlugin(options);
  const server = aiServerPlugin(options);

  return defineYcodeReactPlugin({
    ...server,
    client: client.client,
  });
}

export { aiClientPlugin, createAiPlugin, AiChatPanel, type CreateAiPluginOptions } from './client/index';
export {
  aiServerPlugin,
  ANIMATION_EASES,
  ANIMATION_PRESETS,
  buildPresetInteraction,
  CORE_AGENT_TOOLS,
  createAnthropicProvider,
  createGoogleProvider,
  createMockProvider,
  createOpenAiProvider,
  createYcodeAiHandler,
  DEFAULT_AI_MODELS,
  DESIGN_BRIEF_NAME,
  DESIGN_BRIEF_TOOL,
  designToTailwindClasses,
  getAvailableModels,
  mergeDesignAndClasses,
  pickCreativeSeeds,
  resolveAiProvider,
  runYcodeAgent,
  SDK_SYSTEM_INSTRUCTIONS,
  type AiHandlerConfigComponent,
  type AnimationEase,
  type AnimationPreset,
  type AnimationPresetOptions,
  type AnimationTrigger,
  type CreateYcodeAiHandlerOptions,
} from './server/index';
export type * from './types';
