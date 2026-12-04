import type { Breakpoint, DesignProperties, UIState } from '@lololabs/ycode-core';

const BREAKPOINT_PREFIX: Record<Breakpoint, string> = {
  desktop: '',
  tablet: 'max-lg:',
  mobile: 'max-md:',
};

const STATE_PREFIX: Record<UIState, string> = {
  neutral: '',
  hover: 'hover:',
  focus: 'focus:',
  active: 'active:',
  disabled: 'disabled:',
  current: 'data-[current]:',
};

const JUSTIFY_MAP: Record<string, string> = {
  start: 'justify-start',
  end: 'justify-end',
  center: 'justify-center',
  between: 'justify-between',
  around: 'justify-around',
  evenly: 'justify-evenly',
};

const ALIGN_MAP: Record<string, string> = {
  start: 'items-start',
  end: 'items-end',
  center: 'items-center',
  baseline: 'items-baseline',
  stretch: 'items-stretch',
};

const SELF_MAP: Record<string, string> = {
  auto: 'self-auto',
  start: 'self-start',
  end: 'self-end',
  center: 'self-center',
  stretch: 'self-stretch',
  baseline: 'self-baseline',
};

const TEXT_ALIGN_MAP: Record<string, string> = {
  left: 'text-left',
  center: 'text-center',
  right: 'text-right',
  justify: 'text-justify',
};

function sanitizeArbitrary(val: string): string {
  return val.trim().replace(/\s+/g, '_');
}

function addPrefixed(
  tokens: string[],
  cls: string | null | undefined,
  prefix: string,
): void {
  if (!cls) return;
  tokens.push(prefix ? `${prefix}${cls}` : cls);
}

/**
 * Convert structured `DesignProperties` into Tailwind v4 utility classes so the
 * Design sidebar panel and live canvas stay synchronized without requiring browser CSSOM JIT.
 */
export function designToTailwindClasses(
  design?: DesignProperties,
  breakpoint: Breakpoint = 'desktop',
  uiState: UIState = 'neutral',
): string[] {
  if (!design) return [];
  const prefix = `${BREAKPOINT_PREFIX[breakpoint] ?? ''}${STATE_PREFIX[uiState] ?? ''}`;
  const out: string[] = [];

  const layout = design.layout as Record<string, unknown> | undefined;
  if (layout && layout.isActive !== false) {
    const display = String(layout.display ?? '');
    if (display === 'Flex' || display === 'flex') addPrefixed(out, 'flex', prefix);
    else if (display === 'grid') addPrefixed(out, 'grid', prefix);
    else if (display === 'block') addPrefixed(out, 'block', prefix);
    else if (display === 'inline-block') addPrefixed(out, 'inline-block', prefix);
    else if (display === 'hidden' || display === 'none') addPrefixed(out, 'hidden', prefix);

    const dir = String(layout.flexDirection ?? '');
    if (dir === 'row') addPrefixed(out, 'flex-row', prefix);
    else if (dir === 'column' || dir === 'col') addPrefixed(out, 'flex-col', prefix);
    else if (dir === 'row-reverse') addPrefixed(out, 'flex-row-reverse', prefix);
    else if (dir === 'column-reverse') addPrefixed(out, 'flex-col-reverse', prefix);

    const wrap = String(layout.flexWrap ?? '');
    if (wrap === 'wrap') addPrefixed(out, 'flex-wrap', prefix);
    else if (wrap === 'nowrap') addPrefixed(out, 'flex-nowrap', prefix);

    if (typeof layout.justifyContent === 'string' && JUSTIFY_MAP[layout.justifyContent]) {
      addPrefixed(out, JUSTIFY_MAP[layout.justifyContent], prefix);
    }
    if (typeof layout.alignItems === 'string' && ALIGN_MAP[layout.alignItems]) {
      addPrefixed(out, ALIGN_MAP[layout.alignItems], prefix);
    }
    if (typeof layout.alignSelf === 'string' && SELF_MAP[layout.alignSelf]) {
      addPrefixed(out, SELF_MAP[layout.alignSelf], prefix);
    }
    if (typeof layout.gap === 'string' && layout.gap.trim()) {
      addPrefixed(out, `gap-[${sanitizeArbitrary(layout.gap)}]`, prefix);
    }
    if (typeof layout.gridTemplateColumns === 'string' && layout.gridTemplateColumns.trim()) {
      const cols = layout.gridTemplateColumns.trim();
      const val = /^\d+$/.test(cols) ? `repeat(${cols},minmax(0,1fr))` : sanitizeArbitrary(cols);
      addPrefixed(out, `grid-cols-[${val}]`, prefix);
    }
  }

  const typo = design.typography as Record<string, unknown> | undefined;
  if (typo && typo.isActive !== false) {
    if (typeof typo.fontSize === 'string' && typo.fontSize.trim()) {
      const fs = typo.fontSize.trim();
      addPrefixed(out, `text-[${/^\d+$/.test(fs) ? `${fs}px` : sanitizeArbitrary(fs)}]`, prefix);
    }
    if (typeof typo.fontWeight === 'string' && typo.fontWeight.trim()) {
      addPrefixed(out, `font-[${sanitizeArbitrary(typo.fontWeight)}]`, prefix);
    }
    if (typeof typo.fontFamily === 'string' && typo.fontFamily.trim()) {
      addPrefixed(out, `font-['${sanitizeArbitrary(typo.fontFamily)}']`, prefix);
    }
    if (typeof typo.lineHeight === 'string' && typo.lineHeight.trim()) {
      addPrefixed(out, `leading-[${sanitizeArbitrary(typo.lineHeight)}]`, prefix);
    }
    if (typeof typo.letterSpacing === 'string' && typo.letterSpacing.trim()) {
      addPrefixed(out, `tracking-[${sanitizeArbitrary(typo.letterSpacing)}]`, prefix);
    }
    if (typeof typo.textAlign === 'string' && TEXT_ALIGN_MAP[typo.textAlign]) {
      addPrefixed(out, TEXT_ALIGN_MAP[typo.textAlign], prefix);
    }
    if (typeof typo.color === 'string' && typo.color.trim()) {
      addPrefixed(out, `text-[${sanitizeArbitrary(typo.color)}]`, prefix);
    }
    if (typo.textWrap === 'balance') addPrefixed(out, 'text-balance', prefix);
    if (typo.textWrap === 'pretty') addPrefixed(out, 'text-pretty', prefix);
    if (typo.fontVariantNumeric === 'tabular-nums') addPrefixed(out, 'tabular-nums', prefix);
  }

  const spacing = design.spacing as Record<string, unknown> | undefined;
  if (spacing && spacing.isActive !== false) {
    const map: Record<string, string> = {
      padding: 'p',
      paddingTop: 'pt',
      paddingRight: 'pr',
      paddingBottom: 'pb',
      paddingLeft: 'pl',
      margin: 'm',
      marginTop: 'mt',
      marginRight: 'mr',
      marginBottom: 'mb',
      marginLeft: 'ml',
    };
    for (const [key, tw] of Object.entries(map)) {
      const val = spacing[key];
      if (typeof val === 'string' && val.trim()) {
        addPrefixed(out, val.trim() === 'auto' ? `${tw}-auto` : `${tw}-[${sanitizeArbitrary(val)}]`, prefix);
      }
    }
  }

  const sizing = design.sizing as Record<string, unknown> | undefined;
  if (sizing && sizing.isActive !== false) {
    const map: Record<string, string> = {
      width: 'w',
      height: 'h',
      minWidth: 'min-w',
      maxWidth: 'max-w',
      minHeight: 'min-h',
      maxHeight: 'max-h',
    };
    for (const [key, tw] of Object.entries(map)) {
      const val = sizing[key];
      if (typeof val === 'string' && val.trim()) {
        const clean = val.trim();
        addPrefixed(out, clean === 'auto' ? `${tw}-auto` : `${tw}-[${sanitizeArbitrary(clean)}]`, prefix);
      }
    }
    if (sizing.objectFit === 'cover') addPrefixed(out, 'object-cover', prefix);
    if (sizing.objectFit === 'contain') addPrefixed(out, 'object-contain', prefix);
    if (typeof sizing.aspectRatio === 'string' && sizing.aspectRatio.trim()) {
      addPrefixed(out, `aspect-[${sanitizeArbitrary(sizing.aspectRatio)}]`, prefix);
    }
  }

  const borders = design.borders as Record<string, unknown> | undefined;
  if (borders && borders.isActive !== false) {
    if (typeof borders.borderWidth === 'string' && borders.borderWidth.trim()) {
      addPrefixed(out, `border-[${sanitizeArbitrary(borders.borderWidth)}]`, prefix);
    }
    if (typeof borders.borderStyle === 'string' && borders.borderStyle.trim()) {
      addPrefixed(out, `border-${borders.borderStyle.trim()}`, prefix);
    }
    if (typeof borders.borderColor === 'string' && borders.borderColor.trim()) {
      addPrefixed(out, `border-[${sanitizeArbitrary(borders.borderColor)}]`, prefix);
    }
    if (typeof borders.borderRadius === 'string' && borders.borderRadius.trim()) {
      const r = borders.borderRadius.trim();
      addPrefixed(out, r === '9999px' ? 'rounded-full' : `rounded-[${sanitizeArbitrary(r)}]`, prefix);
    }
  }

  const backgrounds = design.backgrounds as Record<string, unknown> | undefined;
  if (backgrounds && backgrounds.isActive !== false) {
    if (typeof backgrounds.backgroundColor === 'string' && backgrounds.backgroundColor.trim()) {
      const bg = backgrounds.backgroundColor.trim();
      addPrefixed(out, bg === 'transparent' ? 'bg-transparent' : `bg-[${sanitizeArbitrary(bg)}]`, prefix);
    }
    if (typeof backgrounds.backgroundImage === 'string' && backgrounds.backgroundImage.trim()) {
      addPrefixed(out, `bg-[image:${sanitizeArbitrary(backgrounds.backgroundImage)}]`, prefix);
    }
    if (backgrounds.backgroundSize === 'cover') addPrefixed(out, 'bg-cover', prefix);
    if (backgrounds.backgroundSize === 'contain') addPrefixed(out, 'bg-contain', prefix);
    if (backgrounds.backgroundPosition === 'center') addPrefixed(out, 'bg-center', prefix);
    if (backgrounds.backgroundRepeat === 'no-repeat') addPrefixed(out, 'bg-no-repeat', prefix);
  }

  const effects = design.effects as Record<string, unknown> | undefined;
  if (effects && effects.isActive !== false) {
    if (typeof effects.opacity === 'string' && effects.opacity.trim()) {
      addPrefixed(out, `opacity-[${sanitizeArbitrary(effects.opacity)}]`, prefix);
    }
    if (typeof effects.boxShadow === 'string' && effects.boxShadow.trim()) {
      addPrefixed(out, `shadow-[${sanitizeArbitrary(effects.boxShadow)}]`, prefix);
    }
    if (typeof effects.cursor === 'string' && effects.cursor.trim()) {
      addPrefixed(out, `cursor-${effects.cursor.trim()}`, prefix);
    }
    if (typeof effects.backdropBlur === 'string' && effects.backdropBlur.trim()) {
      addPrefixed(out, `backdrop-blur-[${sanitizeArbitrary(effects.backdropBlur)}]`, prefix);
    }
  }

  const pos = design.positioning as Record<string, unknown> | undefined;
  if (pos && pos.isActive !== false) {
    if (typeof pos.position === 'string' && pos.position.trim()) {
      addPrefixed(out, pos.position.trim(), prefix);
    }
    for (const side of ['top', 'right', 'bottom', 'left'] as const) {
      const val = pos[side];
      if (typeof val === 'string' && val.trim()) {
        addPrefixed(out, `${side}-[${sanitizeArbitrary(val)}]`, prefix);
      }
    }
    if (typeof pos.zIndex === 'string' && pos.zIndex.trim()) {
      addPrefixed(out, `z-[${sanitizeArbitrary(pos.zIndex)}]`, prefix);
    }
  }

  const transforms = design.transforms as Record<string, unknown> | undefined;
  if (transforms && transforms.isActive !== false) {
    if (typeof transforms.scale === 'string' && transforms.scale.trim()) {
      addPrefixed(out, `scale-[${sanitizeArbitrary(transforms.scale)}]`, prefix);
    }
    if (typeof transforms.rotate === 'string' && transforms.rotate.trim()) {
      addPrefixed(out, `rotate-[${sanitizeArbitrary(transforms.rotate)}]`, prefix);
    }
  }

  const transitions = design.transitions as Record<string, unknown> | undefined;
  if (transitions && transitions.isActive !== false) {
    if (typeof transitions.transitionProperty === 'string' && transitions.transitionProperty.trim()) {
      addPrefixed(out, transitions.transitionProperty === 'all' ? 'transition-all' : 'transition', prefix);
    }
    if (typeof transitions.duration === 'string' && transitions.duration.trim()) {
      addPrefixed(out, `duration-[${sanitizeArbitrary(transitions.duration)}]`, prefix);
    }
  }

  return out;
}

/**
 * Deep-merge structured `DesignProperties` (auto-marking patched categories `isActive: true`)
 * and synchronize corresponding Tailwind classes into `classes`.
 */
export function mergeDesignAndClasses(
  existingDesign: DesignProperties | undefined,
  existingClasses: string | string[] | undefined,
  designPatch?: DesignProperties,
  options?: {
    breakpoint?: Breakpoint;
    uiState?: UIState;
    extraClasses?: string;
  },
): { design: DesignProperties; classes: string } {
  const nextDesign: DesignProperties = structuredClone(existingDesign ?? {});
  const categories: Array<keyof DesignProperties> = [
    'layout',
    'typography',
    'spacing',
    'sizing',
    'borders',
    'backgrounds',
    'effects',
    'positioning',
    'transforms',
    'transitions',
  ];

  const activePatch: DesignProperties = {};
  if (designPatch) {
    for (const cat of categories) {
      const catPatch = designPatch[cat];
      if (catPatch && typeof catPatch === 'object') {
        const mergedCat = {
          ...(nextDesign[cat] ?? {}),
          ...catPatch,
          isActive: (catPatch as Record<string, unknown>).isActive ?? true,
        };
        nextDesign[cat] = mergedCat;
        activePatch[cat] = mergedCat;
      }
    }
  }

  const currentTokens = (
    Array.isArray(existingClasses) ? existingClasses.join(' ') : existingClasses ?? ''
  )
    .split(/\s+/)
    .filter(Boolean);

  const generatedTokens = designToTailwindClasses(
    activePatch,
    options?.breakpoint ?? 'desktop',
    options?.uiState ?? 'neutral',
  );
  const extraTokens = (options?.extraClasses ?? '').split(/\s+/).filter(Boolean);

  const combined = Array.from(new Set([...currentTokens, ...generatedTokens, ...extraTokens]));
  return {
    design: nextDesign,
    classes: combined.join(' '),
  };
}
