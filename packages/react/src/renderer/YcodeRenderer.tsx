import React from 'react';
import { getLayerClassesString, getLayerText } from '@lololabs/ycode-core';
import type { Layer } from '@lololabs/ycode-core';
import type { YcodeBlockRenderProps, YcodeReactPlugin } from '../plugins/types';

export interface YcodeRendererProps {
  layers: Layer[];
  blocks?: Record<string, React.ComponentType<YcodeBlockRenderProps>>;
  plugins?: YcodeReactPlugin[];
  generatedCss?: string;
  isEditing?: boolean;
  selectedLayerId?: string | null;
  hoveredLayerId?: string | null;
  onSelectLayer?: (layerId: string) => void;
  onHoverLayer?: (layerId: string | null) => void;
  onInlineTextChange?: (layerId: string, text: string) => void;
}

const VOID_TAGS = new Set(['img', 'input', 'hr', 'br']);

function resolveTag(layer: Layer): string {
  const customTag = layer.settings?.tag;
  if (customTag) return customTag;

  switch (layer.name) {
    case 'body':
      return 'div';
    case 'heading':
      return 'h2';
    case 'text':
      return 'p';
    case 'link':
      return 'a';
    case 'image':
      return 'img';
    case 'section':
    case 'header':
    case 'footer':
    case 'nav':
    case 'main':
    case 'article':
    case 'aside':
    case 'button':
    case 'form':
    case 'input':
    case 'textarea':
    case 'select':
    case 'label':
    case 'ul':
    case 'ol':
    case 'li':
    case 'hr':
    case 'span':
    case 'h1':
    case 'h2':
    case 'h3':
    case 'h4':
    case 'h5':
    case 'h6':
    case 'p':
    case 'a':
    case 'img':
      return layer.name;
    default:
      return 'div';
  }
}

function resolveBlockMap(
  blocks?: Record<string, React.ComponentType<YcodeBlockRenderProps>>,
  plugins?: YcodeReactPlugin[],
): Record<string, React.ComponentType<YcodeBlockRenderProps>> {
  const map: Record<string, React.ComponentType<YcodeBlockRenderProps>> = {};
  for (const plugin of plugins ?? []) {
    const renderers = plugin.client?.blockRenderers;
    if (renderers) {
      Object.assign(map, renderers);
    }
  }
  if (blocks) {
    Object.assign(map, blocks);
  }
  return map;
}

function getImageSrc(layer: Layer): string {
  const src = layer.variables?.image?.src;
  if (src && typeof src === 'object' && 'data' in src) {
    const data = src.data as { content?: string; url?: string };
    if (typeof data.content === 'string') return data.content;
    if (typeof data.url === 'string') return data.url;
  }
  if (typeof layer.attributes?.src === 'string') return layer.attributes.src;
  return 'https://placehold.co/800x450/e2e8f0/475569?text=Image';
}

function getImageAlt(layer: Layer): string {
  const alt = layer.variables?.image?.alt;
  if (alt && typeof alt === 'object' && 'data' in alt) {
    const content = (alt.data as { content?: string })?.content;
    if (typeof content === 'string') return content;
  }
  if (typeof layer.attributes?.alt === 'string') return layer.attributes.alt;
  return layer.customName ?? 'Image';
}

function getLinkHref(layer: Layer): string {
  const link = layer.variables?.link;
  if (link?.url?.data?.content) return link.url.data.content;
  if (typeof layer.attributes?.href === 'string') return layer.attributes.href;
  return '#';
}

export function YcodeRenderer({
  layers,
  blocks,
  plugins,
  generatedCss,
  isEditing = false,
  selectedLayerId,
  hoveredLayerId,
  onSelectLayer,
  onHoverLayer,
  onInlineTextChange,
}: YcodeRendererProps) {
  const blockMap = resolveBlockMap(blocks, plugins);

  const renderLayer = (layer: Layer): React.ReactNode => {
    if (layer.hidden || layer.settings?.hidden) return null;

    const className = getLayerClassesString(layer);
    const isSelected = isEditing && selectedLayerId === layer.id;
    const isHovered = isEditing && !isSelected && hoveredLayerId === layer.id;

    const editorAttrs: Record<string, unknown> = isEditing
      ? {
        'data-ycode-layer-id': layer.id,
        'data-ycode-selected': isSelected ? 'true' : undefined,
        'data-ycode-hovered': isHovered ? 'true' : undefined,
        onClick: (e: React.MouseEvent) => {
          e.stopPropagation();
          onSelectLayer?.(layer.id);
        },
        onMouseOver: (e: React.MouseEvent) => {
          e.stopPropagation();
          onHoverLayer?.(layer.id);
        },
        onMouseOut: (e: React.MouseEvent) => {
          e.stopPropagation();
          onHoverLayer?.(null);
        },
      }
      : {};

    const renderedChildren = layer.children?.map(renderLayer) ?? null;

    // Registered custom React block
    if (layer.blockType) {
      const BlockComponent = blockMap[layer.blockType];
      const content = BlockComponent ? (
        <BlockComponent
          layer={layer}
          props={layer.blockProps ?? {}}
          isEditing={isEditing}
        >
          {renderedChildren}
        </BlockComponent>
      ) : (
        <div
          style={{
            padding: '12px',
            border: '1px dashed #94a3b8',
            borderRadius: '8px',
            fontSize: '13px',
            color: '#64748b',
          }}
        >
          Missing block renderer: {layer.blockType}
        </div>
      );

      if (isEditing || className) {
        return (
          <div
            key={layer.id}
            id={layer.settings?.id || undefined}
            className={className || undefined}
            {...editorAttrs}
          >
            {content}
          </div>
        );
      }

      return <React.Fragment key={layer.id}>{content}</React.Fragment>;
    }

    const tag = resolveTag(layer);
    const safeAttrs: Record<string, unknown> = { ...(layer.attributes ?? {}) };
    delete safeAttrs.class;
    delete safeAttrs.className;

    if (layer.settings?.id) {
      safeAttrs.id = layer.settings.id;
    }

    if (layer.settings?.customAttributes) {
      Object.assign(safeAttrs, layer.settings.customAttributes);
    }

    if (tag === 'img') {
      safeAttrs.src = getImageSrc(layer);
      safeAttrs.alt = getImageAlt(layer);
    }

    if (tag === 'a') {
      safeAttrs.href = isEditing ? undefined : getLinkHref(layer);
      if (!isEditing && layer.variables?.link?.target) {
        safeAttrs.target = layer.variables.link.target;
      }
    }

    if (tag === 'button' && isEditing) {
      safeAttrs.type = 'button';
    }

    const textContent = getLayerText(layer);
    const hasChildren = Boolean(layer.children && layer.children.length > 0);
    const isTextEditable =
      isEditing &&
      !hasChildren &&
      (layer.name === 'heading' ||
        layer.name === 'text' ||
        layer.name === 'button' ||
        layer.name === 'link' ||
        layer.name === 'span' ||
        layer.name === 'p' ||
        /^h[1-6]$/.test(tag));

    if (isTextEditable && onInlineTextChange) {
      editorAttrs.contentEditable = true;
      editorAttrs.suppressContentEditableWarning = true;
      editorAttrs.onBlur = (e: React.FocusEvent<HTMLElement>) => {
        const nextText = e.currentTarget.textContent ?? '';
        if (nextText !== textContent) {
          onInlineTextChange(layer.id, nextText);
        }
      };
    }

    if (VOID_TAGS.has(tag)) {
      return React.createElement(tag, {
        key: layer.id,
        className: className || undefined,
        ...safeAttrs,
        ...editorAttrs,
      });
    }

    const innerContent = hasChildren ? renderedChildren : textContent || undefined;

    return React.createElement(
      tag,
      {
        key: layer.id,
        className: className || undefined,
        ...safeAttrs,
        ...editorAttrs,
      },
      innerContent,
    );
  };

  return (
    <>
      {generatedCss ? (
        <style data-ycode-css="true" dangerouslySetInnerHTML={{ __html: generatedCss }} />
      ) : null}
      {layers.map(renderLayer)}
    </>
  );
}
