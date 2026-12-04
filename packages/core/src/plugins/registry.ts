import type { Layer, Page } from '../types/schema';
import type {
  YcodeAgentToolDefinition,
  YcodeBlockDefinition,
  YcodePlugin,
  YcodePluginServerContext,
  YcodeServerRoute,
} from '../types/plugin';

export interface RegisteredPluginRoute {
  pluginId: string;
  fullPath: string;
  route: YcodeServerRoute;
}

export class PluginRegistry {
  private readonly plugins: YcodePlugin[] = [];
  private readonly pluginMap = new Map<string, YcodePlugin>();
  private readonly blockMap = new Map<string, YcodeBlockDefinition>();

  constructor(plugins: YcodePlugin[] = []) {
    const sorted = sortAndValidatePlugins(plugins);
    for (const plugin of sorted) {
      this.plugins.push(plugin);
      this.pluginMap.set(plugin.id, plugin);
      for (const block of plugin.blocks ?? []) {
        this.blockMap.set(block.type, block);
      }
    }
  }

  getPlugins(): YcodePlugin[] {
    return [...this.plugins];
  }

  getPlugin(id: string): YcodePlugin | undefined {
    return this.pluginMap.get(id);
  }

  hasPlugin(id: string): boolean {
    return this.pluginMap.has(id);
  }

  getAllBlocks(): YcodeBlockDefinition[] {
    return Array.from(this.blockMap.values());
  }

  getBlock(type: string): YcodeBlockDefinition | undefined {
    return this.blockMap.get(type);
  }

  getAllServerRoutes(): RegisteredPluginRoute[] {
    const routes: RegisteredPluginRoute[] = [];
    for (const plugin of this.plugins) {
      for (const route of plugin.server?.routes ?? []) {
        const normalized = route.path.startsWith('/') ? route.path : `/${route.path}`;
        const fullPath = route.mountAtRoot
          ? normalized
          : `/plugins/${plugin.id}${normalized === '/' ? '' : normalized}`;
        routes.push({ pluginId: plugin.id, fullPath, route });
      }
    }
    return routes;
  }

  getAllAgentTools(): YcodeAgentToolDefinition[] {
    const toolsByName = new Map<string, YcodeAgentToolDefinition>();
    for (const plugin of this.plugins) {
      for (const tool of plugin.server?.agentTools ?? []) {
        toolsByName.set(tool.name, tool);
      }
    }
    return Array.from(toolsByName.values());
  }

  async getAgentPrompts(
    makeCtx: (pluginId: string) => YcodePluginServerContext,
  ): Promise<string[]> {
    const prompts: string[] = [];
    for (const plugin of this.plugins) {
      const prompt = plugin.server?.agentPrompt;
      if (!prompt) continue;
      if (typeof prompt === 'string') {
        prompts.push(prompt);
      } else {
        const resolved = await prompt(makeCtx(plugin.id));
        if (resolved) prompts.push(resolved);
      }
    }
    return prompts;
  }

  async runBeforeSavePage(
    pageId: string,
    layers: Layer[],
    makeCtx: (pluginId: string) => YcodePluginServerContext,
  ): Promise<Layer[]> {
    let current = layers;
    for (const plugin of this.plugins) {
      const hook = plugin.server?.hooks?.onBeforeSavePage;
      if (!hook) continue;
      const result = await hook({ pageId, layers: current }, makeCtx(plugin.id));
      if (Array.isArray(result)) {
        current = result;
      }
    }
    return current;
  }

  async runAfterSavePage(
    pageId: string,
    layers: Layer[],
    makeCtx: (pluginId: string) => YcodePluginServerContext,
  ): Promise<void> {
    for (const plugin of this.plugins) {
      const hook = plugin.server?.hooks?.onAfterSavePage;
      if (!hook) continue;
      await hook({ pageId, layers }, makeCtx(plugin.id));
    }
  }

  async runPublishPage(
    pageId: string,
    page: Page,
    layers: Layer[],
    makeCtx: (pluginId: string) => YcodePluginServerContext,
  ): Promise<void> {
    for (const plugin of this.plugins) {
      const hook = plugin.server?.hooks?.onPublishPage;
      if (!hook) continue;
      await hook({ pageId, page, layers }, makeCtx(plugin.id));
    }
  }
}

function sortAndValidatePlugins(plugins: YcodePlugin[]): YcodePlugin[] {
  const byId = new Map<string, YcodePlugin>();
  for (const plugin of plugins) {
    if (!plugin.id) {
      throw new Error('Ycode plugin is missing a required "id".');
    }
    if (byId.has(plugin.id)) {
      throw new Error(`Duplicate Ycode plugin id "${plugin.id}".`);
    }
    byId.set(plugin.id, plugin);
  }

  for (const plugin of plugins) {
    for (const dep of plugin.requires ?? []) {
      if (!byId.has(dep)) {
        throw new Error(
          `Ycode plugin "${plugin.id}" requires plugin "${dep}", which is not registered.`,
        );
      }
    }
  }

  const visited = new Set<string>();
  const visiting = new Set<string>();
  const ordered: YcodePlugin[] = [];

  const visit = (plugin: YcodePlugin) => {
    if (visited.has(plugin.id)) return;
    if (visiting.has(plugin.id)) {
      throw new Error(`Circular plugin dependency detected involving "${plugin.id}".`);
    }
    visiting.add(plugin.id);
    for (const depId of plugin.requires ?? []) {
      const dep = byId.get(depId);
      if (dep) visit(dep);
    }
    visiting.delete(plugin.id);
    visited.add(plugin.id);
    ordered.push(plugin);
  };

  for (const plugin of plugins) {
    visit(plugin);
  }

  return ordered;
}
