import type React from 'react';
import {
  createStarterPageLayers,
  type BlockPropField,
  type Layer,
  type Page,
} from '@lololabs/ycode-core';
import type { InlineBlockConfig, YcodeBlockRenderProps } from '@lololabs/ycode-react/plugin';

export interface YcodeFieldOption {
  label: string;
  value: string | number | boolean;
}

export type YcodeFieldType =
  | 'text'
  | 'textarea'
  | 'number'
  | 'select'
  | 'radio'
  | 'boolean'
  | 'color'
  | 'url'
  | 'image'
  | 'json'
  | 'custom';

export interface YcodeField {
  type: YcodeFieldType;
  label?: string;
  defaultValue?: unknown;
  description?: string;
  placeholder?: string;
  min?: number;
  max?: number;
  step?: number;
  options?: YcodeFieldOption[];
  render?: (ctx: {
    value: unknown;
    onChange: (value: unknown) => void;
    name: string;
    field: YcodeField;
  }) => React.ReactNode;
}

export interface YcodeComponentRenderContext {
  children?: React.ReactNode;
  isEditing?: boolean;
  layer?: Layer;
}
 
export interface YcodeComponentConfig<TProps = Record<string, any>> {
  label?: string;
  description?: string;
  category?: string;
  icon?: string;
  defaultProps?: Partial<TProps>;
  defaultClasses?: string;
  allowChildren?: boolean;
  fields?: Record<string, YcodeField>;
  render: (props: TProps & YcodeComponentRenderContext) => React.ReactNode;
}

export interface YcodeCategoryConfig {
  title?: string;
  components?: string[];
  defaultExpanded?: boolean;
  visible?: boolean;
}
 
export interface YcodeRootConfig<TRootProps = Record<string, any>> {
  label?: string;
  defaultProps?: Partial<TRootProps>;
  fields?: Record<string, YcodeField>;
  render?: (props: TRootProps & { children: React.ReactNode }) => React.ReactNode;
}
 
export interface YcodeConfig<TComponents extends Record<string, any> = Record<string, any>> {
  components: {
    [K in keyof TComponents]: YcodeComponentConfig<TComponents[K]>;
  };
  categories?: Record<string, YcodeCategoryConfig>;
  root?: YcodeRootConfig;
}
 
export interface YcodeData<TRootProps = Record<string, any>> {
  layers: Layer[];
  root?: {
    props?: TRootProps;
    title?: string;
  };
  generatedCss?: string;
  /** Multi-page sites: full page list (including regular pages and 404/500 error pages) */
  pages?: Page[];
  /** Multi-page sites: folder hierarchy */
  folders?: Array<Record<string, unknown>>;
  /** Multi-page sites: layer trees keyed by `page.id` */
  pageLayers?: Record<string, Layer[]>;
  /** Reusable Master Components & Variants */
  components?: Array<Record<string, unknown>>;
  /** Reusable Layer Styles */
  styles?: Array<Record<string, unknown>>;
  /** Global CSS Color Variables */
  colorVariables?: Array<Record<string, unknown>>;
}

export interface YcodeOverrides {
  headerTitle?: string;
  headerActions?:
    | React.ReactNode
    | ((ctx: {
        data: YcodeData;
        isDirty: boolean;
        publish: () => Promise<void>;
      }) => React.ReactNode);
  hidePagesTab?: boolean;
  hidePublish?: boolean;
}

/**
 * Define a typed Puck-style Ycode component configuration.
 * Keep this file free of `'use client'` so both `<Ycode />` (client) and `<Render />` (RSC) can import it.
 */
 
export function defineYcodeConfig<TConfig extends YcodeConfig<any>>(config: TConfig): TConfig {
  return config;
}

/**
 * Create an initial `YcodeData` document when starting from a blank page.
 */
export function createInitialYcodeData<TRootProps = Record<string, unknown>>(
  partial?: Partial<YcodeData<TRootProps>>,
): YcodeData<TRootProps> {
  return {
    layers:
      partial?.layers && partial.layers.length > 0
        ? partial.layers
        : createStarterPageLayers(),
    root: partial?.root ?? { props: {} as TRootProps },
    generatedCss: partial?.generatedCss ?? '',
  };
}

function toBlockPropField(key: string, field: YcodeField): BlockPropField {
  const mappedType: BlockPropField['type'] =
    field.type === 'custom' ? 'json' : field.type;

  return {
    type: mappedType,
    label: field.label ?? key,
    defaultValue: field.defaultValue,
    description: field.description,
    placeholder: field.placeholder,
    min: field.min,
    max: field.max,
    step: field.step,
    options: field.options?.map((option) => ({
      label: option.label,
      value: String(option.value),
    })),
  };
}

/**
 * Convert a Puck-style `YcodeConfig` into Ycode `InlineBlockConfig[]` entries.
 */
 
export function configToBlocks(config?: YcodeConfig<any>): InlineBlockConfig[] {
  if (!config?.components) {
    return [];
  }

  const categoryByComponent = new Map<string, string>();
  if (config.categories) {
    for (const [categoryKey, categoryConfig] of Object.entries(config.categories)) {
      if (categoryConfig.visible === false) continue;
      const categoryTitle = categoryConfig.title ?? categoryKey;
      for (const componentKey of categoryConfig.components ?? []) {
        categoryByComponent.set(componentKey, categoryTitle);
      }
    }
  }

  return Object.entries(config.components).map(([type, component]) => {
    const propsSchema: Record<string, BlockPropField> = {};
    const defaultProps: Record<string, unknown> = { ...(component.defaultProps ?? {}) };

    if (component.fields) {
      for (const [fieldKey, field] of Object.entries(component.fields)) {
        propsSchema[fieldKey] = toBlockPropField(fieldKey, field);
        if (defaultProps[fieldKey] === undefined && field.defaultValue !== undefined) {
          defaultProps[fieldKey] = field.defaultValue;
        }
      }
    }

    const ComponentRender = component.render;
    const RenderWrapper: React.ComponentType<YcodeBlockRenderProps> = ({
      props,
      children,
      isEditing,
      layer,
    }) => {
      return ComponentRender({
        ...defaultProps,
        ...(props ?? {}),
        children,
        isEditing,
        layer,
      });
    };

    return {
      type,
      label: component.label ?? type,
      description: component.description,
      category: component.category ?? categoryByComponent.get(type) ?? 'Components',
      icon: component.icon,
      defaultProps,
      defaultClasses: component.defaultClasses,
      allowChildren: component.allowChildren,
      propsSchema: Object.keys(propsSchema).length > 0 ? propsSchema : undefined,
      render: RenderWrapper,
    };
  });
}

/**
 * Resolve category display groups from `config.categories` and per-component `category` fields.
 */
export function resolveConfigCategories(
   
  config?: YcodeConfig<any>,
): Array<{ key: string; title: string; components: string[]; defaultExpanded: boolean }> {
  if (!config?.components) {
    return [];
  }

  const groups = new Map<
    string,
    { key: string; title: string; components: string[]; defaultExpanded: boolean }
  >();
  const assigned = new Set<string>();

  if (config.categories) {
    for (const [key, cat] of Object.entries(config.categories)) {
      if (cat.visible === false) continue;
      const members = (cat.components ?? []).filter((name) => Boolean(config.components[name]));
      members.forEach((name) => assigned.add(name));
      groups.set(key, {
        key,
        title: cat.title ?? key,
        components: members,
        defaultExpanded: cat.defaultExpanded ?? true,
      });
    }
  }

  for (const [name, comp] of Object.entries(config.components)) {
    if (assigned.has(name)) continue;
    const categoryKey = comp.category ?? 'Components';
    const existing = groups.get(categoryKey);
    if (existing) {
      existing.components.push(name);
    } else {
      groups.set(categoryKey, {
        key: categoryKey,
        title: categoryKey,
        components: [name],
        defaultExpanded: true,
      });
    }
  }

  return Array.from(groups.values()).filter((group) => group.components.length > 0);
}
