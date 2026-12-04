import {
  generateId,
  type InteractionApplyStyles,
  type InteractionTimeline,
  type InteractionTween,
  type LayerInteraction,
  type TweenProperties,
} from '@lololabs/ycode-core';

export const ANIMATION_PRESETS = [
  'fade-in',
  'fade-in-up',
  'fade-in-down',
  'fade-in-left',
  'fade-in-right',
  'scale-in',
  'hover-lift',
  'hover-scale',
  'hover-fade',
  'hover-color',
  'click-pulse',
  'click-shake',
  'parallax-up',
  'parallax-down',
  'scroll-reveal-stagger',
  'loop-bounce',
  'loop-pulse',
  'loop-spin',
] as const;

export type AnimationPreset = (typeof ANIMATION_PRESETS)[number];

export type AnimationTrigger =
  | 'click'
  | 'hover'
  | 'scroll-into-view'
  | 'while-scrolling'
  | 'load';

export const ANIMATION_EASES = [
  'none',
  'power1.in',
  'power1.inOut',
  'power1.out',
  'back.in',
  'back.inOut',
  'back.out',
] as const;

export type AnimationEase = (typeof ANIMATION_EASES)[number];

export interface AnimationPresetOptions {
  duration?: number;
  delay?: number;
  distance?: string;
  ease?: AnimationEase;
  scale_to?: number;
  background_color?: string;
  stagger?: number;
  repeat?: number;
}

interface PresetMeta {
  defaultTrigger: AnimationTrigger;
  defaultDuration: number;
  defaultEase: AnimationEase;
  applyFromOnLoad: boolean;
  buildTween: (opts: AnimationPresetOptions) => Pick<InteractionTween, 'from' | 'to'>;
  applyStyles?: (opts: AnimationPresetOptions) => InteractionApplyStyles;
  timeline?: Partial<InteractionTimeline>;
}

const PRESETS: Record<AnimationPreset, PresetMeta> = {
  'fade-in': {
    defaultTrigger: 'scroll-into-view',
    defaultDuration: 0.6,
    defaultEase: 'power1.out',
    applyFromOnLoad: true,
    buildTween: () => ({ from: { autoAlpha: '0' }, to: { autoAlpha: '100' } }),
  },
  'fade-in-up': {
    defaultTrigger: 'scroll-into-view',
    defaultDuration: 0.6,
    defaultEase: 'power1.out',
    applyFromOnLoad: true,
    buildTween: (o) => ({
      from: { autoAlpha: '0', y: o.distance ?? '32px' },
      to: { autoAlpha: '100', y: '0px' },
    }),
  },
  'fade-in-down': {
    defaultTrigger: 'scroll-into-view',
    defaultDuration: 0.6,
    defaultEase: 'power1.out',
    applyFromOnLoad: true,
    buildTween: (o) => ({
      from: { autoAlpha: '0', y: `-${(o.distance ?? '32px').replace(/^-/, '')}` },
      to: { autoAlpha: '100', y: '0px' },
    }),
  },
  'fade-in-left': {
    defaultTrigger: 'scroll-into-view',
    defaultDuration: 0.6,
    defaultEase: 'power1.out',
    applyFromOnLoad: true,
    buildTween: (o) => ({
      from: { autoAlpha: '0', x: o.distance ?? '32px' },
      to: { autoAlpha: '100', x: '0px' },
    }),
  },
  'fade-in-right': {
    defaultTrigger: 'scroll-into-view',
    defaultDuration: 0.6,
    defaultEase: 'power1.out',
    applyFromOnLoad: true,
    buildTween: (o) => ({
      from: { autoAlpha: '0', x: `-${(o.distance ?? '32px').replace(/^-/, '')}` },
      to: { autoAlpha: '100', x: '0px' },
    }),
  },
  'scale-in': {
    defaultTrigger: 'scroll-into-view',
    defaultDuration: 0.5,
    defaultEase: 'back.out',
    applyFromOnLoad: true,
    buildTween: () => ({
      from: { autoAlpha: '0', scale: '0.92' },
      to: { autoAlpha: '100', scale: '1' },
    }),
  },
  'hover-lift': {
    defaultTrigger: 'hover',
    defaultDuration: 0.25,
    defaultEase: 'power1.out',
    applyFromOnLoad: false,
    buildTween: (o) => ({
      from: {},
      to: { y: `-${(o.distance ?? '6px').replace(/^-/, '')}` },
    }),
  },
  'hover-scale': {
    defaultTrigger: 'hover',
    defaultDuration: 0.25,
    defaultEase: 'power1.out',
    applyFromOnLoad: false,
    buildTween: (o) => ({
      from: {},
      to: { scale: String(o.scale_to ?? 1.04) },
    }),
  },
  'hover-fade': {
    defaultTrigger: 'hover',
    defaultDuration: 0.2,
    defaultEase: 'power1.out',
    applyFromOnLoad: false,
    buildTween: () => ({ from: {}, to: { autoAlpha: '75' } }),
  },
  'hover-color': {
    defaultTrigger: 'hover',
    defaultDuration: 0.25,
    defaultEase: 'power1.out',
    applyFromOnLoad: false,
    buildTween: (o) => ({
      from: {},
      to: { backgroundColor: o.background_color ?? '#1e293b' },
    }),
  },
  'click-pulse': {
    defaultTrigger: 'click',
    defaultDuration: 0.18,
    defaultEase: 'power1.out',
    applyFromOnLoad: false,
    buildTween: (o) => ({
      from: {},
      to: { scale: String(o.scale_to ?? 0.96) },
    }),
    timeline: { repeat: 1, yoyo: true },
  },
  'click-shake': {
    defaultTrigger: 'click',
    defaultDuration: 0.12,
    defaultEase: 'power1.inOut',
    applyFromOnLoad: false,
    buildTween: (o) => ({
      from: {},
      to: { x: o.distance ?? '6px' },
    }),
    timeline: { repeat: 3, yoyo: true },
  },
  'parallax-up': {
    defaultTrigger: 'while-scrolling',
    defaultDuration: 1,
    defaultEase: 'none',
    applyFromOnLoad: false,
    buildTween: (o) => ({
      from: { y: o.distance ?? '40px' },
      to: { y: `-${(o.distance ?? '40px').replace(/^-/, '')}` },
    }),
    timeline: { scrub: true, scrollStart: 'top bottom', scrollEnd: 'bottom top' },
  },
  'parallax-down': {
    defaultTrigger: 'while-scrolling',
    defaultDuration: 1,
    defaultEase: 'none',
    applyFromOnLoad: false,
    buildTween: (o) => ({
      from: { y: `-${(o.distance ?? '40px').replace(/^-/, '')}` },
      to: { y: o.distance ?? '40px' },
    }),
    timeline: { scrub: true, scrollStart: 'top bottom', scrollEnd: 'bottom top' },
  },
  'scroll-reveal-stagger': {
    defaultTrigger: 'scroll-into-view',
    defaultDuration: 0.55,
    defaultEase: 'power1.out',
    applyFromOnLoad: true,
    buildTween: (o) => ({
      from: { autoAlpha: '0', y: o.distance ?? '24px' },
      to: { autoAlpha: '100', y: '0px' },
    }),
  },
  'loop-bounce': {
    defaultTrigger: 'load',
    defaultDuration: 0.9,
    defaultEase: 'power1.inOut',
    applyFromOnLoad: false,
    buildTween: (o) => ({
      from: { y: '0px' },
      to: { y: `-${(o.distance ?? '10px').replace(/^-/, '')}` },
    }),
    timeline: { repeat: -1, yoyo: true },
  },
  'loop-pulse': {
    defaultTrigger: 'load',
    defaultDuration: 1.2,
    defaultEase: 'power1.inOut',
    applyFromOnLoad: false,
    buildTween: (o) => ({
      from: { scale: '1' },
      to: { scale: String(o.scale_to ?? 1.05) },
    }),
    timeline: { repeat: -1, yoyo: true },
  },
  'loop-spin': {
    defaultTrigger: 'load',
    defaultDuration: 4,
    defaultEase: 'none',
    applyFromOnLoad: false,
    buildTween: () => ({ from: { rotation: '0' }, to: { rotation: '360' } }),
    timeline: { repeat: -1, yoyo: false },
  },
};

function computeApplyStyles(
  from: TweenProperties,
  applyOnLoad: boolean,
): InteractionApplyStyles {
  const styles: InteractionApplyStyles = {};
  const mode = applyOnLoad ? 'on-load' : 'on-trigger';
  for (const key of Object.keys(from) as Array<keyof TweenProperties>) {
    if (from[key] !== undefined && from[key] !== null) {
      styles[key] = mode;
    }
  }
  return styles;
}

/**
 * Build a complete Ycode `LayerInteraction` object from an animation preset.
 */
export function buildPresetInteraction(
  preset: AnimationPreset,
  targetLayerIds: string[],
  triggerOverride?: AnimationTrigger,
  options: AnimationPresetOptions = {},
): LayerInteraction {
  const meta = PRESETS[preset];
  const trigger = triggerOverride ?? meta.defaultTrigger;
  const duration = options.duration ?? meta.defaultDuration;
  const ease = options.ease ?? meta.defaultEase;
  const baseDelay = options.delay ?? 0;
  const staggerStep = preset === 'scroll-reveal-stagger' ? (options.stagger ?? 0.1) : 0;

  const timeline: InteractionTimeline = {
    breakpoints: ['desktop', 'tablet', 'mobile'],
    repeat: options.repeat ?? meta.timeline?.repeat ?? 0,
    yoyo: meta.timeline?.yoyo ?? (trigger === 'hover'),
    ...(trigger === 'scroll-into-view'
      ? { scrollStart: 'top 85%', toggleActions: 'play none none none' }
      : {}),
    ...meta.timeline,
  };

  const tweens: InteractionTween[] = targetLayerIds.map((layerId, idx) => {
    const { from, to } = meta.buildTween(options);
    return {
      id: generateId('twn'),
      layer_id: layerId,
      position: Number((baseDelay + idx * staggerStep).toFixed(3)),
      duration,
      ease,
      from,
      to,
      apply_styles: meta.applyStyles
        ? meta.applyStyles(options)
        : computeApplyStyles(from, meta.applyFromOnLoad),
    };
  });

  return {
    id: generateId('int'),
    trigger,
    timeline,
    tweens,
  };
}
