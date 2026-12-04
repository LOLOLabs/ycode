import { z } from 'zod';
import {
  findLayerById,
  generateId,
  updateLayerById,
  type LayerInteraction,
  type YcodeAgentToolDefinition,
} from '@lololabs/ycode-core';
import {
  ANIMATION_EASES,
  ANIMATION_PRESETS,
  type AnimationEase,
  type AnimationPreset,
  type AnimationTrigger,
  buildPresetInteraction,
} from './animation-presets';
import { errText, loadDraftLayers, okJson } from './tool-utils';

export const INTERACTION_AGENT_TOOLS: YcodeAgentToolDefinition[] = [
  {
    name: 'add_animation',
    description:
      'Add a GSAP-powered animation/interaction to one or more layers using a built-in preset (`fade-in`, `fade-in-up`, `hover-lift`, `hover-scale`, `click-pulse`, `parallax-up`, `scroll-reveal-stagger`, `loop-bounce`, etc.).',
    group: 'core',
    inputSchema: {
      pageId: z.string(),
      triggerLayerId: z.string().describe('Layer ID that initiates the interaction (usually the element itself)'),
      targetLayerIds: z.array(z.string()).optional().describe('Target layer IDs to animate (defaults to [triggerLayerId])'),
      preset: z.enum(ANIMATION_PRESETS),
      trigger: z.enum(['click', 'hover', 'scroll-into-view', 'while-scrolling', 'load']).optional(),
      duration: z.number().optional(),
      delay: z.number().optional(),
      distance: z.string().optional(),
      ease: z.enum(ANIMATION_EASES).optional(),
      scaleTo: z.number().optional(),
      backgroundColor: z.string().optional(),
      stagger: z.number().optional(),
      repeat: z.number().optional(),
      replaceExisting: z.boolean().optional(),
    },
    execute: async (args, ctx) => {
      const pageId = String(args.pageId);
      const triggerLayerId = String(args.triggerLayerId);
      const layers = await loadDraftLayers(pageId, ctx);
      if (!findLayerById(layers, triggerLayerId)) {
        return errText(`Trigger layer "${triggerLayerId}" not found on page "${pageId}".`);
      }

      const targets =
        Array.isArray(args.targetLayerIds) && args.targetLayerIds.length > 0
          ? args.targetLayerIds.map(String)
          : [triggerLayerId];

      const interaction = buildPresetInteraction(
        args.preset as AnimationPreset,
        targets,
        args.trigger as AnimationTrigger | undefined,
        {
          duration: typeof args.duration === 'number' ? args.duration : undefined,
          delay: typeof args.delay === 'number' ? args.delay : undefined,
          distance: typeof args.distance === 'string' ? args.distance : undefined,
          ease: args.ease as AnimationEase | undefined,
          scale_to: typeof args.scaleTo === 'number' ? args.scaleTo : undefined,
          background_color: typeof args.backgroundColor === 'string' ? args.backgroundColor : undefined,
          stagger: typeof args.stagger === 'number' ? args.stagger : undefined,
          repeat: typeof args.repeat === 'number' ? args.repeat : undefined,
        },
      );

      const next = updateLayerById(layers, triggerLayerId, (layer) => ({
        ...layer,
        interactions: args.replaceExisting
          ? [interaction]
          : [...(layer.interactions ?? []), interaction],
      }));

      await ctx.dataAdapter.savePageLayers(pageId, next, { published: false }, ctx.requestContext);
      return okJson({
        pageId,
        triggerLayerId,
        interactionId: interaction.id,
        preset: args.preset,
        trigger: interaction.trigger,
      });
    },
  },
  {
    name: 'set_layer_interactions',
    description:
      'Set full custom GSAP interaction timelines (`trigger`, `timeline` with `yoyo`/`repeat`/`breakpoints`/`scrub`, and `tweens` with `from`/`to`/`apply_styles`) on a layer — use for toggles, accordions, mobile menus, or multi-step timelines.',
    group: 'core',
    inputSchema: {
      pageId: z.string(),
      layerId: z.string(),
      interactions: z.array(
        z.object({
          id: z.string().optional(),
          trigger: z.enum(['click', 'hover', 'scroll-into-view', 'while-scrolling', 'load']),
          timeline: z.object({
            breakpoints: z.array(z.enum(['desktop', 'tablet', 'mobile'])).optional(),
            repeat: z.number().optional(),
            yoyo: z.boolean().optional(),
            scrollStart: z.string().optional(),
            scrollEnd: z.string().optional(),
            scrub: z.union([z.boolean(), z.number()]).optional(),
            toggleActions: z.string().optional(),
          }),
          tweens: z.array(
            z.object({
              id: z.string().optional(),
              layer_id: z.string(),
              position: z.union([z.number(), z.string()]).optional(),
              duration: z.number().optional(),
              ease: z.string().optional(),
              from: z.record(z.string(), z.string().nullable()),
              to: z.record(z.string(), z.string().nullable()),
              apply_styles: z.record(z.string(), z.enum(['on-load', 'on-trigger'])).optional(),
            }),
          ),
        }),
      ),
      append: z.boolean().optional(),
    },
    execute: async (args, ctx) => {
      const pageId = String(args.pageId);
      const layerId = String(args.layerId);
      const layers = await loadDraftLayers(pageId, ctx);
      if (!findLayerById(layers, layerId)) {
        return errText(`Layer "${layerId}" not found on page "${pageId}".`);
      }

      const rawList = Array.isArray(args.interactions) ? args.interactions : [];
      const normalized: LayerInteraction[] = rawList.map((item) => {
        const rawItem = item as Record<string, unknown>;
        const tl = (rawItem.timeline ?? {}) as Record<string, unknown>;
        const rawTweens = Array.isArray(rawItem.tweens) ? rawItem.tweens : [];
        return {
          id: typeof rawItem.id === 'string' ? rawItem.id : generateId('int'),
          trigger: rawItem.trigger as LayerInteraction['trigger'],
          timeline: {
            breakpoints: (Array.isArray(tl.breakpoints)
              ? tl.breakpoints
              : ['desktop', 'tablet', 'mobile']) as LayerInteraction['timeline']['breakpoints'],
            repeat: typeof tl.repeat === 'number' ? tl.repeat : 0,
            yoyo: Boolean(tl.yoyo),
            ...(typeof tl.scrollStart === 'string' ? { scrollStart: tl.scrollStart } : {}),
            ...(typeof tl.scrollEnd === 'string' ? { scrollEnd: tl.scrollEnd } : {}),
            ...(tl.scrub !== undefined ? { scrub: tl.scrub as boolean | number } : {}),
            ...(typeof tl.toggleActions === 'string' ? { toggleActions: tl.toggleActions } : {}),
          },
          tweens: rawTweens.map((tw) => {
            const t = tw as Record<string, unknown>;
            return {
              id: typeof t.id === 'string' ? t.id : generateId('twn'),
              layer_id: String(t.layer_id),
              position: (t.position ?? 0) as number | string,
              duration: typeof t.duration === 'number' ? t.duration : 0.4,
              ease: typeof t.ease === 'string' ? t.ease : 'power1.out',
              from: (t.from ?? {}) as LayerInteraction['tweens'][number]['from'],
              to: (t.to ?? {}) as LayerInteraction['tweens'][number]['to'],
              apply_styles: (t.apply_styles ?? {}) as LayerInteraction['tweens'][number]['apply_styles'],
            };
          }),
        };
      });

      const next = updateLayerById(layers, layerId, (layer) => ({
        ...layer,
        interactions: args.append
          ? [...(layer.interactions ?? []), ...normalized]
          : normalized,
      }));

      await ctx.dataAdapter.savePageLayers(pageId, next, { published: false }, ctx.requestContext);
      return okJson({ pageId, layerId, interactionCount: normalized.length });
    },
  },
  {
    name: 'clear_layer_animations',
    description: 'Remove one or all interactions/animations from a layer.',
    group: 'core',
    inputSchema: {
      pageId: z.string(),
      layerId: z.string(),
      interactionId: z.string().optional().describe('Omit to remove all interactions on this layer'),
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
        interactions: args.interactionId
          ? (layer.interactions ?? []).filter((i) => i.id !== args.interactionId)
          : [],
      }));

      await ctx.dataAdapter.savePageLayers(pageId, next, { published: false }, ctx.requestContext);
      return okJson({ pageId, layerId, cleared: args.interactionId ?? 'all' });
    },
  },
];
