import { z } from 'zod';
import type { PageSettings, YcodeAgentToolDefinition } from '@lololabs/ycode-core';
import { errText, okJson } from './tool-utils';

export const PAGE_SETTINGS_AGENT_TOOLS: YcodeAgentToolDefinition[] = [
  {
    name: 'update_page_settings',
    description:
      'Update page metadata and settings: `name`, `slug`, `seo` (`title`, `description`, `image`, `noindex`), and `custom_code` (`head`, `body`).',
    group: 'core',
    inputSchema: {
      pageId: z.string(),
      name: z.string().optional(),
      slug: z.string().optional(),
      seoTitle: z.string().optional(),
      seoDescription: z.string().optional(),
      seoImage: z.string().nullable().optional(),
      seoNoindex: z.boolean().optional(),
      customCodeHead: z.string().optional(),
      customCodeBody: z.string().optional(),
    },
    execute: async (args, ctx) => {
      const pageId = String(args.pageId);
      const page = await ctx.dataAdapter.getPage(pageId, ctx.requestContext);
      if (!page) {
        return errText(`Page "${pageId}" not found.`);
      }

      const nextSettings: PageSettings = {
        ...(page.settings ?? {}),
        seo: {
          ...(page.settings?.seo ?? {}),
          ...(typeof args.seoTitle === 'string' ? { title: args.seoTitle } : {}),
          ...(typeof args.seoDescription === 'string' ? { description: args.seoDescription } : {}),
          ...(args.seoImage !== undefined ? { image: args.seoImage as string | null } : {}),
          ...(typeof args.seoNoindex === 'boolean' ? { noindex: args.seoNoindex } : {}),
        },
        custom_code: {
          ...(page.settings?.custom_code ?? {}),
          ...(typeof args.customCodeHead === 'string' ? { head: args.customCodeHead } : {}),
          ...(typeof args.customCodeBody === 'string' ? { body: args.customCodeBody } : {}),
        },
      };

      const updated = await ctx.dataAdapter.updatePage(
        pageId,
        {
          ...(typeof args.name === 'string' ? { name: args.name } : {}),
          ...(typeof args.slug === 'string' ? { slug: args.slug } : {}),
          settings: nextSettings,
        },
        ctx.requestContext,
      );

      return okJson({ page: updated });
    },
  },
];
