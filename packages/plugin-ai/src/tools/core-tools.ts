import { z } from 'zod';
import {
  createBlockLayer,
  createLayer,
  findLayerById,
  insertLayer,
  moveLayer,
  removeLayerById,
  setLayerText,
  updateLayerById,
} from '@lololabs/ycode-core';
import type { Layer, YcodeAgentToolDefinition } from '@lololabs/ycode-core';
import { DESIGN_BRIEF_TOOL } from './design-brief';
import { DESIGN_AGENT_TOOLS } from './design-tools';
import { INTERACTION_AGENT_TOOLS } from './interaction-tools';
import { COMPONENT_AGENT_TOOLS } from './component-tools';
import { PAGE_SETTINGS_AGENT_TOOLS } from './page-settings-tools';
import { errText, loadDraftLayers, okJson } from './tool-utils';

export const CORE_AGENT_TOOLS: YcodeAgentToolDefinition[] = [
  DESIGN_BRIEF_TOOL,
  {
    name: 'list_pages',
    description: 'List all pages in the current site with their IDs, names, and slugs.',
    group: 'core',
    inputSchema: {},
    execute: async (_args, ctx) => {
      const pages = await ctx.dataAdapter.listPages(ctx.requestContext);
      return okJson(pages.map((p) => ({ id: p.id, name: p.name, slug: p.slug, is_published: p.is_published })));
    },
  },
  {
    name: 'get_page_layers',
    description: 'Get the full draft layer tree JSON for a given pageId.',
    group: 'core',
    inputSchema: {
      pageId: z.string().describe('Target page ID'),
    },
    execute: async (args, ctx) => {
      const layers = await loadDraftLayers(String(args.pageId), ctx);
      return okJson({ pageId: args.pageId, layers });
    },
  },
  {
    name: 'create_page',
    description: 'Create a new page with a name and URL slug.',
    group: 'core',
    inputSchema: {
      name: z.string().describe('Display name of the page'),
      slug: z.string().describe('URL slug, e.g. /pricing'),
    },
    execute: async (args, ctx) => {
      const page = await ctx.dataAdapter.createPage(
        { name: String(args.name), slug: String(args.slug) },
        ctx.requestContext,
      );
      return okJson({ page });
    },
  },
  {
    name: 'add_layer',
    description: 'Add a standard HTML/Ycode layer (section, div, heading, text, button, link, image) to a page.',
    group: 'core',
    inputSchema: {
      pageId: z.string().describe('Page ID to edit'),
      parentId: z.string().nullable().optional().describe('Parent layer ID (defaults to body)'),
      name: z.string().describe('Element type: section, div, heading, text, button, link, image'),
      customName: z.string().optional().describe('Readable label in the layer tree'),
      classes: z.string().optional().describe('Tailwind CSS utility classes'),
      text: z.string().optional().describe('Text content for heading, text, button, or link'),
      tag: z.string().optional().describe('Optional HTML tag override, e.g. h1, h2, p'),
      index: z.number().optional().describe('Optional child insertion index'),
    },
    execute: async (args, ctx) => {
      const pageId = String(args.pageId);
      const layers = await loadDraftLayers(pageId, ctx);
      let newLayer = createLayer(String(args.name), {
        customName: typeof args.customName === 'string' ? args.customName : undefined,
        classes: typeof args.classes === 'string' ? args.classes : '',
        settings: typeof args.tag === 'string' ? { tag: args.tag } : undefined,
      });
      if (typeof args.text === 'string') {
        newLayer = setLayerText(newLayer, args.text);
      }
      const next = insertLayer(
        layers,
        args.parentId === undefined ? 'body' : (args.parentId as string | null),
        newLayer,
        typeof args.index === 'number' ? args.index : undefined,
      );
      await ctx.dataAdapter.savePageLayers(pageId, next, { published: false }, ctx.requestContext);
      return okJson({ addedLayerId: newLayer.id, pageId });
    },
  },
  {
    name: 'update_layer',
    description: 'Update classes, text, customName, or attributes of an existing layer.',
    group: 'core',
    inputSchema: {
      pageId: z.string(),
      layerId: z.string(),
      classes: z.string().optional(),
      text: z.string().optional(),
      customName: z.string().optional(),
      blockProps: z.record(z.string(), z.unknown()).optional(),
    },
    execute: async (args, ctx) => {
      const pageId = String(args.pageId);
      const layerId = String(args.layerId);
      const layers = await loadDraftLayers(pageId, ctx);
      if (!findLayerById(layers, layerId)) {
        return errText(`Layer "${layerId}" not found on page "${pageId}".`);
      }
      const next = updateLayerById(layers, layerId, (layer) => {
        let updated = { ...layer };
        if (typeof args.classes === 'string') updated.classes = args.classes;
        if (typeof args.customName === 'string') updated.customName = args.customName;
        if (args.blockProps && typeof args.blockProps === 'object') {
          updated.blockProps = { ...(layer.blockProps ?? {}), ...(args.blockProps as Record<string, unknown>) };
        }
        if (typeof args.text === 'string') updated = setLayerText(updated, args.text);
        return updated;
      });
      await ctx.dataAdapter.savePageLayers(pageId, next, { published: false }, ctx.requestContext);
      return okJson({ updatedLayerId: layerId, pageId });
    },
  },
  {
    name: 'delete_layer',
    description: 'Remove a layer from a page by ID (cannot delete body).',
    group: 'core',
    inputSchema: {
      pageId: z.string(),
      layerId: z.string(),
    },
    execute: async (args, ctx) => {
      const pageId = String(args.pageId);
      const layerId = String(args.layerId);
      if (layerId === 'body') return errText('Cannot delete the root body layer.');
      const layers = await loadDraftLayers(pageId, ctx);
      const next = removeLayerById(layers, layerId);
      await ctx.dataAdapter.savePageLayers(pageId, next, { published: false }, ctx.requestContext);
      return okJson({ deletedLayerId: layerId, pageId });
    },
  },
  {
    name: 'move_layer',
    description: 'Move an existing layer to another parent layer or index.',
    group: 'core',
    inputSchema: {
      pageId: z.string(),
      layerId: z.string(),
      targetParentId: z.string().nullable(),
      targetIndex: z.number().optional(),
    },
    execute: async (args, ctx) => {
      const pageId = String(args.pageId);
      const layers = await loadDraftLayers(pageId, ctx);
      const next = moveLayer(
        layers,
        String(args.layerId),
        args.targetParentId as string | null,
        typeof args.targetIndex === 'number' ? args.targetIndex : undefined,
      );
      await ctx.dataAdapter.savePageLayers(pageId, next, { published: false }, ctx.requestContext);
      return okJson({ movedLayerId: args.layerId, pageId });
    },
  },
  {
    name: 'replace_page_layers',
    description: 'Replace the entire layer tree of a page (useful when scaffolding a full new page layout).',
    group: 'core',
    inputSchema: {
      pageId: z.string(),
      layers: z.array(z.record(z.string(), z.unknown())),
    },
    execute: async (args, ctx) => {
      const pageId = String(args.pageId);
      const layers = args.layers as unknown as Layer[];
      await ctx.dataAdapter.savePageLayers(pageId, layers, { published: false }, ctx.requestContext);
      return okJson({ pageId, layerCount: layers.length });
    },
  },
  {
    name: 'list_registered_blocks',
    description: 'List custom React/plugin blocks registered in the host app along with their prop schemas.',
    group: 'core',
    inputSchema: {},
    execute: async (_args, ctx) => {
      const blocks = ctx.server.getRegisteredBlocks();
      return okJson({ blocks });
    },
  },
  {
    name: 'add_custom_block',
    description: 'Insert a registered custom React/plugin block into a page with typed blockProps.',
    group: 'core',
    inputSchema: {
      pageId: z.string(),
      blockType: z.string().describe('Registered block type identifier'),
      props: z.record(z.string(), z.unknown()).optional(),
      parentId: z.string().nullable().optional(),
      classes: z.string().optional(),
      index: z.number().optional(),
    },
    execute: async (args, ctx) => {
      const pageId = String(args.pageId);
      const blockType = String(args.blockType);
      const blockDef = ctx.server.getRegisteredBlocks().find((b) => b.type === blockType);
      if (!blockDef) {
        return errText(`Custom block "${blockType}" is not registered.`);
      }
      const layers = await loadDraftLayers(pageId, ctx);
      const newLayer = createBlockLayer(
        blockDef,
        (args.props as Record<string, unknown>) ?? {},
        typeof args.classes === 'string' ? { classes: args.classes } : {},
      );
      const next = insertLayer(
        layers,
        args.parentId === undefined ? 'body' : (args.parentId as string | null),
        newLayer,
        typeof args.index === 'number' ? args.index : undefined,
      );
      await ctx.dataAdapter.savePageLayers(pageId, next, { published: false }, ctx.requestContext);
      return okJson({ addedBlockLayerId: newLayer.id, blockType, pageId });
    },
  },
  ...DESIGN_AGENT_TOOLS,
  ...INTERACTION_AGENT_TOOLS,
  ...COMPONENT_AGENT_TOOLS,
  ...PAGE_SETTINGS_AGENT_TOOLS,
];
