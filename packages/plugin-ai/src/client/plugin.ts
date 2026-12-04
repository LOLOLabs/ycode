import { Sparkles } from 'lucide-react';
import { defineYcodeReactPlugin } from '@lololabs/ycode-react';
import type { YcodeReactPlugin } from '@lololabs/ycode-react';
import type { AiPluginOptions } from '../types';
import { AiChatPanel } from './AiChatPanel';

export interface CreateAiPluginOptions extends AiPluginOptions {
  /** Host AI API route, e.g. `'/api/ycode-ai'` (matches Puck's `createAiPlugin({ host })`) */
  host?: string;
  /** Alias for `host` */
  endpoint?: string;
  /** Optional tab title override (defaults to `'AI'`) */
  title?: string;
}

export function aiClientPlugin(options?: CreateAiPluginOptions): YcodeReactPlugin<CreateAiPluginOptions> {
  const aiEndpoint = options?.host ?? options?.endpoint;
  return defineYcodeReactPlugin({
    id: 'ai-agent',
    name: 'AI Agent',
    version: '0.1.0',
    description: 'AI Builder chat sidebar',
    options,
    client: {
      aiEndpoint,
      slots: {
        rightSidebarTabs: [
          {
            id: 'ai-agent',
            label: options?.title ?? 'AI',
            icon: Sparkles,
            component: AiChatPanel,
          },
        ],
      },
    },
  });
}

/**
 * Puck-style AI plugin factory for `<Ycode plugins={[createAiPlugin({ host: '/api/ycode-ai' })]} />`.
 */
export function createAiPlugin(options?: CreateAiPluginOptions): YcodeReactPlugin<CreateAiPluginOptions> {
  return aiClientPlugin({
    host: '/api/ycode-ai',
    ...options,
  });
}
