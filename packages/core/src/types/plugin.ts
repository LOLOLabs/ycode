import type { AssetStorageAdapter, DataAdapter, YcodeRequestContext } from './adapters';
import type { Layer, Page } from './schema';

export interface BlockPropField {
  type:
    | 'text'
    | 'textarea'
    | 'number'
    | 'boolean'
    | 'select'
    | 'radio'
    | 'color'
    | 'url'
    | 'image'
    | 'json';
  label: string;
  defaultValue?: unknown;
  options?: Array<{ label: string; value: string }>;
  description?: string;
  placeholder?: string;
  min?: number;
  max?: number;
  step?: number;
}

export interface YcodeBlockDefinition {
  type: string;
  label: string;
  category?: string;
  icon?: string;
  description?: string;
  defaultProps?: Record<string, unknown>;
  defaultClasses?: string;
  propsSchema?: Record<string, BlockPropField>;
  allowChildren?: boolean;
}

export interface YcodeAgentToolResult {
  content: Array<{ type: string; text?: string; [key: string]: unknown }>;
  isError?: boolean;
}

export interface YcodePluginServerContext {
  server: YcodeServerRef;
  dataAdapter: DataAdapter;
  storageAdapter?: AssetStorageAdapter;
  requestContext: YcodeRequestContext;
  pluginId: string;
}

/** Minimal server reference passed into plugins to avoid circular imports */
export interface YcodeServerRef {
  readonly basePath: string;
  readonly dataAdapter: DataAdapter;
  readonly storageAdapter?: AssetStorageAdapter;
  readonly compileCss?: (layers: Layer[]) => Promise<string> | string;
  getRegisteredBlocks(): YcodeBlockDefinition[];
  getAllAgentTools(): YcodeAgentToolDefinition[];
  getAgentPrompts(ctx: YcodePluginServerContext): Promise<string[]>;
  hasPlugin(pluginId: string): boolean;
}

export interface YcodeAgentToolDefinition {
  name: string;
  description: string;
  group?: string;
  /** Zod raw shape (e.g. `{ title: z.string() }`). Kept structurally typed so host Zod minor versions interoperate cleanly. */
   
  inputSchema: Record<string, any>;
  execute: (
    args: Record<string, unknown>,
    ctx: YcodePluginServerContext,
  ) => Promise<YcodeAgentToolResult>;
}

export interface YcodeRouteRequest {
  request: Request;
  params: Record<string, string>;
  query: URLSearchParams;
  context: YcodePluginServerContext;
  json: <T = unknown>() => Promise<T>;
}

export type YcodeHttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export interface YcodeServerRoute {
  method: YcodeHttpMethod;
  /** Relative to `/plugins/<pluginId>`, or top-level when `mountAtRoot: true` */
  path: string;
  mountAtRoot?: boolean;
  public?: boolean;
  handler: (req: YcodeRouteRequest) => Promise<Response> | Response;
}

export interface YcodePluginHooks {
  onBeforeSavePage?: (
    payload: { pageId: string; layers: Layer[] },
    ctx: YcodePluginServerContext,
  ) => Promise<Layer[] | void> | Layer[] | void;
  onAfterSavePage?: (
    payload: { pageId: string; layers: Layer[] },
    ctx: YcodePluginServerContext,
  ) => Promise<void> | void;
  onPublishPage?: (
    payload: { pageId: string; page: Page; layers: Layer[] },
    ctx: YcodePluginServerContext,
  ) => Promise<void> | void;
}

export interface YcodePluginServerConfig {
  routes?: YcodeServerRoute[];
  agentTools?: YcodeAgentToolDefinition[];
  agentPrompt?: string | ((ctx: YcodePluginServerContext) => string | Promise<string>);
  hooks?: YcodePluginHooks;
}

export interface YcodePlugin<TOptions = unknown> {
  id: string;
  name: string;
  version?: string;
  description?: string;
  requires?: string[];
  enhances?: string[];
  options?: TOptions;
  blocks?: YcodeBlockDefinition[];
  server?: YcodePluginServerConfig;
  /** UI extensions are typed strictly by `@lololabs/ycode-react` (`defineYcodeReactPlugin`) */
  client?: Record<string, unknown>;
}

export function defineYcodePlugin<TOptions = unknown>(
  plugin: YcodePlugin<TOptions>,
): YcodePlugin<TOptions> {
  return plugin;
}
