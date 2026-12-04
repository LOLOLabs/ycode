import type React from 'react';
import type {
  Breakpoint,
  Layer,
  Page,
  YcodeBlockDefinition,
  YcodePlugin,
  YcodeProjectData,
} from '@lololabs/ycode-core';

export interface YcodeBlockRenderProps {
  layer: Layer;
  props: Record<string, unknown>;
  children?: React.ReactNode;
  isEditing: boolean;
}

export interface YcodeBuilderApi {
  getPages(): Page[];
  getActivePage(): Page | null;
  getActiveLayers(): Layer[];
  getSelectedLayer(): Layer | null;
  setActivePage(pageId: string): void;
  selectLayer(layerId: string | null): void;
  setBreakpoint(breakpoint: Breakpoint): void;
  setLeftTab(tab: string): void;
  setRightTab(tab: string): void;
  addLayer(name: string, parentId?: string | null, overrides?: Partial<Layer>): Layer;
  addBlock(
    blockType: string,
    props?: Record<string, unknown>,
    parentId?: string | null,
  ): Layer | null;
  updateLayer(layerId: string, patch: Partial<Layer>): void;
  updateLayerText(layerId: string, text: string): void;
  removeLayer(layerId: string): void;
  replaceActivePageLayers(layers: Layer[]): void;
  applyExternalPageChange(pageId: string, layers: Layer[], layersBefore?: Layer[]): void;
  undo(): void;
  redo(): void;
  undoLastAiTurn(): void;
  saveActivePage(): Promise<void>;
  publishActivePage(): Promise<void>;
  exportProjectData(): YcodeProjectData;
}

export interface YcodeSlotProps {
  api: YcodeBuilderApi;
  selectedLayer: Layer | null;
  activePage: Page | null;
  pluginId: string;
}

export interface YcodeSidebarTabExtension {
  id: string;
  label: string;
  icon?: React.ComponentType<{ className?: string }>;
  component: React.ComponentType<YcodeSlotProps>;
}

export interface YcodeToolbarExtension {
  id: string;
  component: React.ComponentType<YcodeSlotProps>;
}

export interface YcodeInspectorSectionExtension {
  id: string;
  title: string;
  match?: (layer: Layer) => boolean;
  component: React.ComponentType<YcodeSlotProps>;
}

export interface YcodeCanvasOverlayExtension {
  id: string;
  component: React.ComponentType<YcodeSlotProps>;
}

export interface YcodeModalExtension {
  id: string;
  component: React.ComponentType<YcodeSlotProps>;
}

export interface YcodeReactPluginSlots {
  leftSidebarTabs?: YcodeSidebarTabExtension[];
  rightSidebarTabs?: YcodeSidebarTabExtension[];
  toolbarLeft?: YcodeToolbarExtension[];
  toolbarRight?: YcodeToolbarExtension[];
  inspectorSections?: YcodeInspectorSectionExtension[];
  canvasOverlays?: YcodeCanvasOverlayExtension[];
  modals?: YcodeModalExtension[];
}

export interface YcodeReactPluginClient {
  slots?: YcodeReactPluginSlots;
  blockRenderers?: Record<string, React.ComponentType<YcodeBlockRenderProps>>;
  onMount?: (api: YcodeBuilderApi) => (() => void) | void;
}

export interface YcodeReactPlugin<TOptions = unknown> extends YcodePlugin<TOptions> {
  client?: YcodeReactPluginClient & Record<string, unknown>;
}

export interface InlineBlockConfig extends YcodeBlockDefinition {
  render: React.ComponentType<YcodeBlockRenderProps>;
}

export function defineYcodeReactPlugin<TOptions = unknown>(
  plugin: YcodeReactPlugin<TOptions>,
): YcodeReactPlugin<TOptions> {
  return plugin;
}
