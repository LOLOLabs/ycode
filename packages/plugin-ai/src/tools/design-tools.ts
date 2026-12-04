import { z } from 'zod';
import {
  createBlockLayer,
  createLayer,
  findLayerById,
  generateId,
  insertLayer,
  removeLayerById,
  setLayerText,
  updateLayerById,
} from '@lololabs/ycode-core';
import type {
  Breakpoint,
  DesignProperties,
  Layer,
  LayerSettings,
  LinkSettings,
  UIState,
  YcodeAgentToolDefinition,
} from '@lololabs/ycode-core';
import { mergeDesignAndClasses } from './design-mapper';
import { errText, loadDraftLayers, okJson } from './tool-utils';

export const DESIGN_AGENT_TOOLS: YcodeAgentToolDefinition[] = [
  {
    name: 'update_layer_design',
    description:
      'Update structured Design panel properties (`layout`, `typography`, `spacing`, `sizing`, `borders`, `backgrounds`, `effects`, `positioning`, `transforms`, `transitions`) and automatically sync Tailwind utility classes. Supports responsive breakpoints and hover/focus states.',
    group: 'core',
    inputSchema: {
      pageId: z.string(),
      layerId: z.string(),
      design: z
        .record(z.string(), z.record(z.string(), z.unknown()))
        .describe('Design categories object, e.g. { typography: { color: "#111", fontSize: "20px" }, spacing: { padding: "24px" } }'),
      breakpoint: z.enum(['desktop', 'tablet', 'mobile']).optional(),
      uiState: z.enum(['neutral', 'hover', 'focus', 'active', 'disabled', 'current']).optional(),
      extraClasses: z.string().optional().describe('Optional extra Tailwind classes to merge'),
    },
    execute: async (args, ctx) => {
      const pageId = String(args.pageId);
      const layerId = String(args.layerId);
      const layers = await loadDraftLayers(pageId, ctx);
      if (!findLayerById(layers, layerId)) {
        return errText(`Layer "${layerId}" not found on page "${pageId}".`);
      }

      const next = updateLayerById(layers, layerId, (layer) => {
        const merged = mergeDesignAndClasses(
          layer.design,
          layer.classes,
          args.design as DesignProperties,
          {
            breakpoint: args.breakpoint as Breakpoint | undefined,
            uiState: args.uiState as UIState | undefined,
            extraClasses: typeof args.extraClasses === 'string' ? args.extraClasses : undefined,
          },
        );
        return {
          ...layer,
          design: merged.design,
          classes: merged.classes,
        };
      });

      await ctx.dataAdapter.savePageLayers(pageId, next, { published: false }, ctx.requestContext);
      return okJson({ updatedLayerId: layerId, pageId });
    },
  },
  {
    name: 'update_layer_settings',
    description:
      'Update layer Settings (`tag`, HTML `id`, `hidden`, `keepInHtml`, `customAttributes`, `htmlEmbed`), HTML `attributes`, and `customName`.',
    group: 'core',
    inputSchema: {
      pageId: z.string(),
      layerId: z.string(),
      customName: z.string().optional(),
      tag: z.string().optional().describe('Semantic HTML tag, e.g. h1, h2, p, a, article, nav'),
      id: z.string().optional().describe('HTML id / anchor target'),
      hidden: z.boolean().optional(),
      keepInHtml: z.boolean().optional(),
      customAttributes: z.record(z.string(), z.string()).optional(),
      attributes: z.record(z.string(), z.unknown()).optional(),
      htmlEmbedCode: z.string().optional(),
    },
    execute: async (args, ctx) => {
      const pageId = String(args.pageId);
      const layerId = String(args.layerId);
      const layers = await loadDraftLayers(pageId, ctx);
      if (!findLayerById(layers, layerId)) {
        return errText(`Layer "${layerId}" not found on page "${pageId}".`);
      }

      const next = updateLayerById(layers, layerId, (layer) => {
        const settings: LayerSettings = { ...(layer.settings ?? {}) };
        if (typeof args.tag === 'string') settings.tag = args.tag;
        if (typeof args.id === 'string') settings.id = args.id;
        if (typeof args.hidden === 'boolean') settings.hidden = args.hidden;
        if (typeof args.keepInHtml === 'boolean') settings.keepInHtml = args.keepInHtml;
        if (args.customAttributes && typeof args.customAttributes === 'object') {
          settings.customAttributes = {
            ...(settings.customAttributes ?? {}),
            ...(args.customAttributes as Record<string, string>),
          };
        }
        if (typeof args.htmlEmbedCode === 'string') {
          settings.htmlEmbed = { code: args.htmlEmbedCode };
        }

        return {
          ...layer,
          ...(typeof args.customName === 'string' ? { customName: args.customName } : {}),
          settings,
          ...(args.attributes && typeof args.attributes === 'object'
            ? {
              attributes: {
                ...(layer.attributes ?? {}),
                ...(args.attributes as Record<string, unknown>),
              },
            }
            : {}),
        };
      });

      await ctx.dataAdapter.savePageLayers(pageId, next, { published: false }, ctx.requestContext);
      return okJson({ updatedLayerId: layerId, pageId });
    },
  },
  {
    name: 'update_layer_link',
    description: 'Configure navigation link settings on a button, link, or interactive layer.',
    group: 'core',
    inputSchema: {
      pageId: z.string(),
      layerId: z.string(),
      type: z.enum(['url', 'page', 'email', 'phone', 'asset']),
      url: z.string().optional(),
      page_id: z.string().optional(),
      target: z.enum(['_self', '_blank']).optional(),
      rel: z.string().optional(),
      download: z.boolean().optional(),
    },
    execute: async (args, ctx) => {
      const pageId = String(args.pageId);
      const layerId = String(args.layerId);
      const layers = await loadDraftLayers(pageId, ctx);
      if (!findLayerById(layers, layerId)) {
        return errText(`Layer "${layerId}" not found on page "${pageId}".`);
      }

      const next = updateLayerById(layers, layerId, (layer) => {
        const link: LinkSettings = {
          type: args.type as LinkSettings['type'],
          ...(typeof args.url === 'string'
            ? { url: { type: 'dynamic_text', data: { content: args.url } } }
            : {}),
          ...(typeof args.page_id === 'string' ? { page_id: args.page_id } : {}),
          ...(args.target ? { target: args.target as '_self' | '_blank' } : {}),
          ...(typeof args.rel === 'string' ? { rel: args.rel } : {}),
          ...(typeof args.download === 'boolean' ? { download: args.download } : {}),
        };
        return {
          ...layer,
          variables: {
            ...(layer.variables ?? {}),
            link,
          },
        };
      });

      await ctx.dataAdapter.savePageLayers(pageId, next, { published: false }, ctx.requestContext);
      return okJson({ updatedLayerId: layerId, linkType: args.type });
    },
  },
  {
    name: 'update_layer_image',
    description: 'Set or replace the image `src` URL and `alt` text on an image layer.',
    group: 'core',
    inputSchema: {
      pageId: z.string(),
      layerId: z.string(),
      src: z.string(),
      alt: z.string().optional(),
      assetId: z.string().nullable().optional(),
    },
    execute: async (args, ctx) => {
      const pageId = String(args.pageId);
      const layerId = String(args.layerId);
      const layers = await loadDraftLayers(pageId, ctx);
      if (!findLayerById(layers, layerId)) {
        return errText(`Layer "${layerId}" not found on page "${pageId}".`);
      }

      const next = updateLayerById(layers, layerId, (layer) => ({
        ...layer,
        attributes: {
          ...(layer.attributes ?? {}),
          src: String(args.src),
          ...(typeof args.alt === 'string' ? { alt: args.alt } : {}),
        },
        variables: {
          ...(layer.variables ?? {}),
          image: {
            src: args.assetId
              ? { type: 'asset', data: { asset_id: String(args.assetId), url: String(args.src) } }
              : { type: 'dynamic_text', data: { content: String(args.src) } },
            ...(typeof args.alt === 'string'
              ? { alt: { type: 'dynamic_text', data: { content: args.alt } } }
              : {}),
          },
        },
      }));

      await ctx.dataAdapter.savePageLayers(pageId, next, { published: false }, ctx.requestContext);
      return okJson({ updatedLayerId: layerId, src: args.src });
    },
  },
  {
    name: 'batch_operations',
    description:
      'Execute multiple layer operations (add_layer, update_design, update_settings, update_text, add_custom_block, delete_layer) atomically in one turn.',
    group: 'core',
    inputSchema: {
      pageId: z.string(),
      operations: z.array(
        z.object({
          op: z.enum([
            'add_layer',
            'update_design',
            'update_settings',
            'update_text',
            'add_custom_block',
            'delete_layer',
          ]),
          id: z.string().optional().describe('Optional explicit layer ID for new layers (lets later ops target children)'),
          layerId: z.string().optional().describe('Target layerId for updates/deletes'),
          parentId: z.string().nullable().optional(),
          name: z.string().optional(),
          customName: z.string().optional(),
          classes: z.string().optional(),
          text: z.string().optional(),
          tag: z.string().optional(),
          design: z.record(z.string(), z.record(z.string(), z.unknown())).optional(),
          settings: z.record(z.string(), z.unknown()).optional(),
          breakpoint: z.enum(['desktop', 'tablet', 'mobile']).optional(),
          uiState: z.enum(['neutral', 'hover', 'focus', 'active', 'disabled', 'current']).optional(),
          blockType: z.string().optional(),
          props: z.record(z.string(), z.unknown()).optional(),
          index: z.number().optional(),
        }),
      ),
    },
    execute: async (args, ctx) => {
      const pageId = String(args.pageId);
      let layers = await loadDraftLayers(pageId, ctx);
      const addedIds: string[] = [];
      const ops = Array.isArray(args.operations) ? args.operations : [];

      for (const op of ops as Array<Record<string, unknown>>) {
        const kind = String(op.op);
        if (kind === 'add_layer') {
          const merged = mergeDesignAndClasses(
            undefined,
            typeof op.classes === 'string' ? op.classes : '',
            op.design as DesignProperties | undefined,
          );
          let layer = createLayer(String(op.name ?? 'div'), {
            id: typeof op.id === 'string' ? op.id : undefined,
            customName: typeof op.customName === 'string' ? op.customName : undefined,
            classes: merged.classes,
            design: Object.keys(merged.design).length > 0 ? merged.design : undefined,
            settings: {
              ...((op.settings as LayerSettings | undefined) ?? {}),
              ...(typeof op.tag === 'string' ? { tag: op.tag } : {}),
            },
          });
          if (typeof op.text === 'string') layer = setLayerText(layer, op.text);
          layers = insertLayer(
            layers,
            op.parentId === undefined ? 'body' : (op.parentId as string | null),
            layer,
            typeof op.index === 'number' ? op.index : undefined,
          );
          addedIds.push(layer.id);
        } else if (kind === 'add_custom_block' && typeof op.blockType === 'string') {
          const blockDef = ctx.server.getRegisteredBlocks().find((b) => b.type === op.blockType);
          if (!blockDef) continue;
          const layer = createBlockLayer(
            blockDef,
            (op.props as Record<string, unknown>) ?? {},
            {
              ...(typeof op.id === 'string' ? { id: op.id } : {}),
              ...(typeof op.classes === 'string' ? { classes: op.classes } : {}),
            },
          );
          layers = insertLayer(
            layers,
            op.parentId === undefined ? 'body' : (op.parentId as string | null),
            layer,
            typeof op.index === 'number' ? op.index : undefined,
          );
          addedIds.push(layer.id);
        } else if (kind === 'update_design' && typeof op.layerId === 'string') {
          layers = updateLayerById(layers, op.layerId, (layer) => {
            const merged = mergeDesignAndClasses(
              layer.design,
              layer.classes,
              op.design as DesignProperties | undefined,
              {
                breakpoint: op.breakpoint as Breakpoint | undefined,
                uiState: op.uiState as UIState | undefined,
                extraClasses: typeof op.classes === 'string' ? op.classes : undefined,
              },
            );
            return { ...layer, design: merged.design, classes: merged.classes };
          });
        } else if (kind === 'update_settings' && typeof op.layerId === 'string') {
          layers = updateLayerById(layers, op.layerId, (layer) => ({
            ...layer,
            ...(typeof op.customName === 'string' ? { customName: op.customName } : {}),
            settings: {
              ...(layer.settings ?? {}),
              ...((op.settings as LayerSettings | undefined) ?? {}),
              ...(typeof op.tag === 'string' ? { tag: op.tag } : {}),
            },
          }));
        } else if (kind === 'update_text' && typeof op.layerId === 'string' && typeof op.text === 'string') {
          layers = updateLayerById(layers, op.layerId, (layer) => setLayerText(layer, String(op.text)));
        } else if (kind === 'delete_layer' && typeof op.layerId === 'string' && op.layerId !== 'body') {
          layers = removeLayerById(layers, op.layerId);
        }
      }

      await ctx.dataAdapter.savePageLayers(pageId, layers, { published: false }, ctx.requestContext);
      return okJson({ pageId, appliedOps: ops.length, addedIds });
    },
  },
  {
    name: 'list_design_tokens',
    description: 'List existing color variables and reusable layer styles on the site.',
    group: 'core',
    inputSchema: {},
    execute: async (_args, ctx) => {
      const [colorVariables, layerStyles] = await Promise.all([
        ctx.dataAdapter.listColorVariables(ctx.requestContext),
        ctx.dataAdapter.listStyles(ctx.requestContext),
      ]);
      return okJson({ colorVariables, layerStyles });
    },
  },
  {
    name: 'upsert_color_variable',
    description: 'Create or update a named global color variable token (hex/rgba).',
    group: 'core',
    inputSchema: {
      id: z.string().optional(),
      name: z.string(),
      value: z.string(),
    },
    execute: async (args, ctx) => {
      const now = new Date().toISOString();
      const saved = await ctx.dataAdapter.saveColorVariable(
        {
          id: typeof args.id === 'string' ? args.id : generateId('clr'),
          name: String(args.name),
          value: String(args.value),
          created_at: now,
          updated_at: now,
        },
        ctx.requestContext,
      );
      return okJson({ colorVariable: saved });
    },
  },
  {
    name: 'upsert_layer_style',
    description: 'Create or update a reusable shared LayerStyle class/design preset.',
    group: 'core',
    inputSchema: {
      id: z.string().optional(),
      name: z.string(),
      classes: z.string().optional(),
      design: z.record(z.string(), z.record(z.string(), z.unknown())).optional(),
    },
    execute: async (args, ctx) => {
      const now = new Date().toISOString();
      const merged = mergeDesignAndClasses(
        undefined,
        typeof args.classes === 'string' ? args.classes : '',
        args.design as DesignProperties | undefined,
      );
      const saved = await ctx.dataAdapter.saveStyle(
        {
          id: typeof args.id === 'string' ? args.id : generateId('sty'),
          name: String(args.name),
          kind: 'base',
          classes: merged.classes,
          design: merged.design,
          is_published: false,
          created_at: now,
          updated_at: now,
          deleted_at: null,
        },
        ctx.requestContext,
      );
      return okJson({ layerStyle: saved });
    },
  },
];
