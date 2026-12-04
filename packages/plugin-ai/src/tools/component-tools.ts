import { z } from 'zod';
import {
  cloneLayerTree,
  createLayer,
  findLayerById,
  generateId,
  insertLayer,
  updateLayerById,
  type Component,
  type ComponentVariant,
  type Layer,
  type YcodeAgentToolDefinition,
} from '@lololabs/ycode-core';
import { errText, loadDraftLayers, okJson } from './tool-utils';

export const COMPONENT_AGENT_TOOLS: YcodeAgentToolDefinition[] = [
  {
    name: 'list_components',
    description: 'List all reusable Master Components and their variant IDs/names.',
    group: 'core',
    inputSchema: {},
    execute: async (_args, ctx) => {
      const components = await ctx.dataAdapter.listComponents(ctx.requestContext);
      return okJson({
        components: components.map((c) => ({
          id: c.id,
          name: c.name,
          variants: (c.variants ?? []).map((v) => ({ id: v.id, name: v.name })),
        })),
      });
    },
  },
  {
    name: 'create_component',
    description:
      'Create a reusable Master Component (with default and optional extra variants) from either an existing page layer subtree (`sourceLayerId`) or explicit `layers`. Optionally swaps the source layer on the page with an instance.',
    group: 'core',
    inputSchema: {
      name: z.string().describe('Component name, e.g. "Navbar", "Service Card", "Footer"'),
      sourcePageId: z.string().optional().describe('Page containing sourceLayerId'),
      sourceLayerId: z.string().optional().describe('Extract this layer subtree into the new component'),
      replaceSourceWithInstance: z.boolean().optional(),
      layers: z.array(z.record(z.string(), z.unknown())).optional(),
      variants: z
        .array(
          z.object({
            name: z.string(),
            layers: z.array(z.record(z.string(), z.unknown())),
          }),
        )
        .optional(),
    },
    execute: async (args, ctx) => {
      const now = new Date().toISOString();
      const compId = generateId('cmp');
      const defaultVariantId = generateId('var');
      let rootLayers: Layer[] = [];

      if (args.sourcePageId && args.sourceLayerId) {
        const pageLayers = await loadDraftLayers(String(args.sourcePageId), ctx);
        const source = findLayerById(pageLayers, String(args.sourceLayerId));
        if (!source) {
          return errText(`Source layer "${args.sourceLayerId}" not found.`);
        }
        rootLayers = [cloneLayerTree([source])[0]];
      } else if (Array.isArray(args.layers)) {
        rootLayers = args.layers as unknown as Layer[];
      } else {
        rootLayers = [
          createLayer('div', {
            customName: String(args.name),
            classes: 'p-6 rounded-xl border border-slate-200 bg-white',
          }),
        ];
      }

      const variants: ComponentVariant[] = [
        { id: defaultVariantId, name: 'Default', layers: rootLayers },
        ...(Array.isArray(args.variants) ? args.variants : []).map((v) => ({
          id: generateId('var'),
          name: String(v.name),
          layers: v.layers as unknown as Layer[],
        })),
      ];

      const component: Component = {
        id: compId,
        name: String(args.name),
        layers: rootLayers,
        variants,
        is_published: false,
        folder: null,
        created_at: now,
        updated_at: now,
        deleted_at: null,
      };

      const saved = await ctx.dataAdapter.saveComponent(component, ctx.requestContext);

      if (args.sourcePageId && args.sourceLayerId && args.replaceSourceWithInstance) {
        const pageId = String(args.sourcePageId);
        const current = await loadDraftLayers(pageId, ctx);
        const next = updateLayerById(current, String(args.sourceLayerId), (layer) => ({
          ...layer,
          customName: saved.name,
          componentId: saved.id,
          componentVariantId: defaultVariantId,
          children: [],
        }));
        await ctx.dataAdapter.savePageLayers(pageId, next, { published: false }, ctx.requestContext);
      }

      return okJson({
        componentId: saved.id,
        name: saved.name,
        defaultVariantId,
        variants: variants.map((v) => ({ id: v.id, name: v.name })),
      });
    },
  },
  {
    name: 'update_component',
    description: 'Update an existing Master Component name, layers, or variants.',
    group: 'core',
    inputSchema: {
      componentId: z.string(),
      name: z.string().optional(),
      variantId: z.string().optional(),
      layers: z.array(z.record(z.string(), z.unknown())).optional(),
    },
    execute: async (args, ctx) => {
      const existing = await ctx.dataAdapter.getComponent(String(args.componentId), ctx.requestContext);
      if (!existing) {
        return errText(`Component "${args.componentId}" not found.`);
      }

      const nextLayers = Array.isArray(args.layers) ? (args.layers as unknown as Layer[]) : undefined;
      let nextVariants = existing.variants ?? [
        { id: generateId('var'), name: 'Default', layers: existing.layers },
      ];
      if (nextLayers) {
        const targetVarId = args.variantId ?? nextVariants[0]?.id;
        nextVariants = nextVariants.map((v) =>
          v.id === targetVarId ? { ...v, layers: nextLayers } : v,
        );
      }

      const saved = await ctx.dataAdapter.saveComponent(
        {
          ...existing,
          ...(typeof args.name === 'string' ? { name: args.name } : {}),
          layers: nextVariants[0]?.layers ?? existing.layers,
          variants: nextVariants,
          updated_at: new Date().toISOString(),
        },
        ctx.requestContext,
      );

      return okJson({ componentId: saved.id, name: saved.name });
    },
  },
  {
    name: 'instantiate_component',
    description: 'Insert an instance of an existing Master Component (and optional variant) onto a page.',
    group: 'core',
    inputSchema: {
      pageId: z.string(),
      componentId: z.string(),
      variantId: z.string().optional(),
      parentId: z.string().nullable().optional(),
      index: z.number().optional(),
    },
    execute: async (args, ctx) => {
      const comp = await ctx.dataAdapter.getComponent(String(args.componentId), ctx.requestContext);
      if (!comp) {
        return errText(`Component "${args.componentId}" not found.`);
      }
      const pageId = String(args.pageId);
      const layers = await loadDraftLayers(pageId, ctx);
      const variantId =
        typeof args.variantId === 'string' ? args.variantId : comp.variants?.[0]?.id;
      const instance = createLayer('div', {
        customName: comp.name,
        componentId: comp.id,
        componentVariantId: variantId,
        children: [],
      });

      const next = insertLayer(
        layers,
        args.parentId === undefined ? 'body' : (args.parentId as string | null),
        instance,
        typeof args.index === 'number' ? args.index : undefined,
      );

      await ctx.dataAdapter.savePageLayers(pageId, next, { published: false }, ctx.requestContext);
      return okJson({ addedInstanceLayerId: instance.id, componentId: comp.id, variantId, pageId });
    },
  },
];
