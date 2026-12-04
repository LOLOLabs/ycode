import { createStarterPageLayers } from '@lololabs/ycode-core';
import type { Layer, YcodePluginServerContext } from '@lololabs/ycode-core';

export function okJson(data: unknown) {
  return {
    content: [{ type: 'text', text: JSON.stringify(data, null, 2) }],
  };
}

export function errText(message: string) {
  return {
    content: [{ type: 'text', text: message }],
    isError: true,
  };
}

export async function loadDraftLayers(
  pageId: string,
  ctx: YcodePluginServerContext,
): Promise<Layer[]> {
  const pl = await ctx.dataAdapter.getPageLayers(pageId, { published: false }, ctx.requestContext);
  return pl?.layers ?? createStarterPageLayers();
}
