/**
 * Canonical Ycode SDK Data Schemas
 *
 * Designed to stay 100% compatible with Ycode's standalone JSON structures
 * while adding SDK extension points (`blockType`, `blockProps`, `pluginData`).
 */

export type Breakpoint = 'mobile' | 'tablet' | 'desktop';
export type UIState = 'neutral' | 'hover' | 'focus' | 'active' | 'disabled' | 'current';

export interface DesignProperties {
  layout?: Record<string, unknown>;
  typography?: Record<string, unknown>;
  spacing?: Record<string, unknown>;
  sizing?: Record<string, unknown>;
  borders?: Record<string, unknown>;
  backgrounds?: Record<string, unknown>;
  effects?: Record<string, unknown>;
  positioning?: Record<string, unknown>;
  transforms?: Record<string, unknown>;
  transitions?: Record<string, unknown>;
}

export interface DynamicTextVariable {
  type: 'dynamic_text';
  data: {
    content: string;
  };
}

export interface AssetVariable {
  type: 'asset';
  data: {
    asset_id: string | null;
    url?: string;
  };
}

export interface LinkSettings {
  type?: 'url' | 'page' | 'email' | 'phone' | 'asset' | 'field';
  url?: DynamicTextVariable;
  page_id?: string | null;
  target?: '_self' | '_blank';
  rel?: string;
  download?: boolean;
}

export interface LayerVariables {
  text?: DynamicTextVariable | { type: string; data: Record<string, unknown> };
  image?: {
    src?: DynamicTextVariable | AssetVariable | { type: string; data: Record<string, unknown> };
    alt?: DynamicTextVariable;
  };
  link?: LinkSettings;
  [key: string]: unknown;
}

export interface LayerSettings {
  id?: string;
  tag?: string;
  hidden?: boolean;
  keepInHtml?: boolean;
  customAttributes?: Record<string, string>;
  htmlEmbed?: {
    code?: string;
  };
  [key: string]: unknown;
}

export type ApplyStyles = 'on-load' | 'on-trigger';

export type TweenPropertyKey =
  | 'x'
  | 'y'
  | 'rotation'
  | 'scale'
  | 'skewX'
  | 'skewY'
  | 'autoAlpha'
  | 'display'
  | 'width'
  | 'height'
  | 'backgroundColor'
  | 'filterBlur'
  | 'filterBrightness'
  | 'filterGrayscale';

export type InteractionApplyStyles = Partial<Record<TweenPropertyKey, ApplyStyles>>;

export type TweenProperties = {
  [K in TweenPropertyKey]?: string | null;
};

export interface InteractionTween {
  id: string;
  layer_id: string;
  position: number | string;
  duration: number;
  ease: string;
  from: TweenProperties;
  to: TweenProperties;
  apply_styles: InteractionApplyStyles;
  splitText?: {
    type: 'chars' | 'words' | 'lines';
    stagger: { amount: number };
  };
}

export interface InteractionTimeline {
  breakpoints: Breakpoint[];
  repeat: number;
  yoyo: boolean;
  scrollStart?: string;
  scrollEnd?: string;
  scrub?: boolean | number;
  toggleActions?: string;
}

export interface LayerInteraction {
  id: string;
  trigger: 'click' | 'hover' | 'scroll-into-view' | 'while-scrolling' | 'load';
  timeline: InteractionTimeline;
  tweens: InteractionTween[];
}

export interface Layer {
  id: string;
  key?: string;
  name: string;
  customName?: string;
  classes: string | string[];
  children?: Layer[];
  open?: boolean;
  hidden?: boolean;
  attributes?: Record<string, unknown>;
  design?: DesignProperties;
  settings?: LayerSettings;
  styleId?: string;
  styleIds?: string[];
  styleOverrides?: {
    classes?: string;
    design?: DesignProperties;
  };
  componentId?: string;
  componentVariantId?: string;
  componentOverrides?: Record<string, unknown>;
  variables?: LayerVariables;

  /** Animations & GSAP Interactions */
  interactions?: LayerInteraction[];

  /** SDK Extension: registered custom React/host block identifier (e.g. 'pricing-card') */
  blockType?: string;
  /** SDK Extension: typed props passed to the registered block renderer */
  blockProps?: Record<string, unknown>;
  /** SDK Extension: namespaced metadata written by plugins */
  pluginData?: Record<string, unknown>;
}

export interface LayerStyle {
  id: string;
  name: string;
  group?: string;
  kind?: 'base' | 'combo' | 'global';
  classes: string;
  design?: DesignProperties;
  is_published: boolean;
  created_at: string;
  updated_at: string;
  deleted_at?: string | null;
}

export interface ColorVariable {
  id: string;
  name: string;
  value: string;
  created_at?: string;
  updated_at?: string;
}

export interface ComponentVariant {
  id: string;
  name: string;
  layers: Layer[];
}

export interface Component {
  id: string;
  name: string;
  layers: Layer[];
  variants?: ComponentVariant[];
  is_published: boolean;
  folder?: string | null;
  created_at: string;
  updated_at: string;
  deleted_at?: string | null;
}

export interface PageSettings {
  seo?: {
    image?: string | null;
    title?: string;
    description?: string;
    noindex?: boolean;
  };
  custom_code?: {
    head?: string;
    body?: string;
  };
  [key: string]: unknown;
}

export interface Page {
  id: string;
  slug: string;
  name: string;
  page_folder_id: string | null;
  order: number;
  depth: number;
  is_index: boolean;
  is_dynamic: boolean;
  error_page: number | null;
  settings: PageSettings;
  is_published: boolean;
  is_publishable: boolean;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface PageLayers {
  id: string;
  page_id: string;
  layers: Layer[];
  is_published: boolean;
  generated_css?: string;
  created_at: string;
  updated_at?: string;
  deleted_at: string | null;
}

export interface YcodeProjectData {
  pages: Page[];
  pageLayers: Record<string, PageLayers>;
  publishedPageLayers?: Record<string, PageLayers>;
  components: Component[];
  layerStyles: LayerStyle[];
  colorVariables: ColorVariable[];
  settings: Record<string, unknown>;
}
