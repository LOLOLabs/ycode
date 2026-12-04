import React, { useState } from 'react';
import {
  Box,
  ChevronDown,
  ChevronRight,
  Copy,
  FileText,
  Layers,
  Plus,
  Trash2,
} from 'lucide-react';
import type { Layer } from '@lololabs/ycode-core';
import { useYcodeBuilderApi, useYcodePlugins, useYcodeStore } from '../context/YcodeProvider';

const BUILTIN_ELEMENTS: Array<{
  name: string;
  label: string;
  defaultClasses: string;
  defaultText?: string;
}> = [
  { name: 'section', label: 'Section', defaultClasses: 'mx-auto max-w-5xl px-6 py-12' },
  { name: 'div', label: 'Container (Div)', defaultClasses: 'flex flex-col gap-4 p-4' },
  { name: 'heading', label: 'Heading', defaultClasses: 'text-3xl font-bold text-slate-900', defaultText: 'New Heading' },
  { name: 'text', label: 'Paragraph', defaultClasses: 'text-base text-slate-600', defaultText: 'Edit this paragraph text.' },
  { name: 'button', label: 'Button', defaultClasses: 'rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white', defaultText: 'Click me' },
  { name: 'link', label: 'Link', defaultClasses: 'text-indigo-600 underline hover:text-indigo-500', defaultText: 'Learn more' },
  { name: 'image', label: 'Image', defaultClasses: 'w-full rounded-lg object-cover' },
];

function LayerTreeItem({
  layer,
  depth,
  selectedId,
  onSelect,
  onDuplicate,
  onRemove,
}: {
  layer: Layer;
  depth: number;
  selectedId: string | null;
  onSelect: (id: string) => void;
  onDuplicate: (id: string) => void;
  onRemove: (id: string) => void;
}) {
  const [expanded, setExpanded] = useState(true);
  const hasChildren = Boolean(layer.children && layer.children.length > 0);
  const label = layer.customName || layer.blockType || layer.name;

  return (
    <div>
      <div
        className="ycode-tree-row"
        data-selected={selectedId === layer.id ? 'true' : 'false'}
        style={{ paddingLeft: 6 + depth * 12 }}
        onClick={() => onSelect(layer.id)}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 4, minWidth: 0 }}>
          {hasChildren ? (
            <button
              type="button"
              style={{
                background: 'none',
                border: 'none',
                color: 'inherit',
                cursor: 'pointer',
                padding: 0,
                display: 'inline-flex',
              }}
              onClick={(e) => {
                e.stopPropagation();
                setExpanded(!expanded);
              }}
            >
              {expanded ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
            </button>
          ) : (
            <span style={{ width: 12, display: 'inline-block' }} />
          )}
          <span
            style={{
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
              fontSize: 12,
            }}
          >
            {label}
          </span>
          {layer.blockType ? <span className="ycode-badge">Block</span> : null}
        </div>

        {layer.name !== 'body' ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
            <button
              type="button"
              title="Duplicate"
              style={{
                background: 'none',
                border: 'none',
                color: 'var(--yc-text-muted)',
                cursor: 'pointer',
                padding: 2,
              }}
              onClick={(e) => {
                e.stopPropagation();
                onDuplicate(layer.id);
              }}
            >
              <Copy size={11} />
            </button>
            <button
              type="button"
              title="Delete"
              style={{
                background: 'none',
                border: 'none',
                color: 'var(--yc-text-muted)',
                cursor: 'pointer',
                padding: 2,
              }}
              onClick={(e) => {
                e.stopPropagation();
                onRemove(layer.id);
              }}
            >
              <Trash2 size={11} />
            </button>
          </div>
        ) : null}
      </div>

      {hasChildren && expanded
        ? layer.children!.map((child) => (
          <LayerTreeItem
            key={child.id}
            layer={child}
            depth={depth + 1}
            selectedId={selectedId}
            onSelect={onSelect}
            onDuplicate={onDuplicate}
            onRemove={onRemove}
          />
        ))
        : null}
    </div>
  );
}

export function LeftSidebar() {
  const api = useYcodeBuilderApi();
  const { plugins, blocks } = useYcodePlugins();
  const pages = useYcodeStore((s) => s.pages);
  const activePageId = useYcodeStore((s) => s.activePageId);
  const pageLayers = useYcodeStore((s) => s.pageLayers);
  const selectedLayerId = useYcodeStore((s) => s.selectedLayerId);
  const leftTab = useYcodeStore((s) => s.leftTab);
  const setLeftTab = useYcodeStore((s) => s.setLeftTab);
  const setActivePage = useYcodeStore((s) => s.setActivePage);
  const createPage = useYcodeStore((s) => s.createPage);
  const deletePage = useYcodeStore((s) => s.deletePage);
  const selectLayer = useYcodeStore((s) => s.selectLayer);
  const duplicateLayer = useYcodeStore((s) => s.duplicateLayer);
  const removeLayer = useYcodeStore((s) => s.removeLayer);
  const addLayer = useYcodeStore((s) => s.addLayer);
  const addBlock = useYcodeStore((s) => s.addBlock);

  const [newPageName, setNewPageName] = useState('');
  const [newPageSlug, setNewPageSlug] = useState('');

  const layers = pageLayers[activePageId]?.layers ?? [];
  const activePage = pages.find((p) => p.id === activePageId) ?? null;
  const selectedLayer = api.getSelectedLayer();

  const pluginTabs = plugins.flatMap((plugin) =>
    (plugin.client?.slots?.leftSidebarTabs ?? []).map((tab) => ({
      ...tab,
      pluginId: plugin.id,
    })),
  );

  const handleCreatePage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPageName.trim()) return;
    const slug = newPageSlug.trim() || `/${newPageName.trim().toLowerCase().replace(/\s+/g, '-')}`;
    await createPage(newPageName.trim(), slug);
    setNewPageName('');
    setNewPageSlug('');
  };

  return (
    <aside className="ycode-sidebar">
      <div className="ycode-tabs">
        <button
          type="button"
          className="ycode-tab"
          data-active={leftTab === 'layers' ? 'true' : 'false'}
          onClick={() => setLeftTab('layers')}
        >
          <Layers size={13} />
          <span>Layers</span>
        </button>
        <button
          type="button"
          className="ycode-tab"
          data-active={leftTab === 'elements' ? 'true' : 'false'}
          onClick={() => setLeftTab('elements')}
        >
          <Plus size={13} />
          <span>Add</span>
        </button>
        <button
          type="button"
          className="ycode-tab"
          data-active={leftTab === 'pages' ? 'true' : 'false'}
          onClick={() => setLeftTab('pages')}
        >
          <FileText size={13} />
          <span>Pages</span>
        </button>

        {pluginTabs.map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={`${tab.pluginId}:${tab.id}`}
              type="button"
              className="ycode-tab"
              data-active={leftTab === tab.id ? 'true' : 'false'}
              onClick={() => setLeftTab(tab.id)}
            >
              {Icon ? <Icon className="ycode-icon" /> : null}
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      <div className="ycode-panel-body">
        {leftTab === 'layers' ? (
          layers.map((layer) => (
            <LayerTreeItem
              key={layer.id}
              layer={layer}
              depth={0}
              selectedId={selectedLayerId}
              onSelect={selectLayer}
              onDuplicate={duplicateLayer}
              onRemove={removeLayer}
            />
          ))
        ) : null}

        {leftTab === 'elements' ? (
          <div>
            <div className="ycode-section">
              <div className="ycode-section-title">Elements</div>
              <div className="ycode-grid-2">
                {BUILTIN_ELEMENTS.map((item) => (
                  <button
                    key={item.name}
                    type="button"
                    className="ycode-btn"
                    style={{ justifyContent: 'flex-start' }}
                    onClick={() => {
                      addLayer(item.name, undefined, {
                        customName: item.label,
                        classes: item.defaultClasses,
                        variables: item.defaultText
                          ? { text: { type: 'dynamic_text', data: { content: item.defaultText } } }
                          : undefined,
                      });
                    }}
                  >
                    <Plus size={12} />
                    <span>{item.label}</span>
                  </button>
                ))}
              </div>
            </div>

            {blocks.length > 0 ? (
              <div className="ycode-section" style={{ borderBottom: 'none' }}>
                <div className="ycode-section-title">Plugin &amp; Custom Blocks</div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {blocks.map((block) => (
                    <button
                      key={block.type}
                      type="button"
                      className="ycode-btn"
                      style={{ justifyContent: 'flex-start', height: 'auto', padding: '8px 10px' }}
                      onClick={() => addBlock(block.type)}
                    >
                      <Box size={14} />
                      <div style={{ textAlign: 'left' }}>
                        <div style={{ fontWeight: 600 }}>{block.label}</div>
                        {block.description ? (
                          <div style={{ fontSize: 11, color: 'var(--yc-text-muted)' }}>
                            {block.description}
                          </div>
                        ) : null}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        ) : null}

        {leftTab === 'pages' ? (
          <div>
            <div className="ycode-section">
              <div className="ycode-section-title">Site Pages</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                {pages.map((page) => (
                  <div
                    key={page.id}
                    className="ycode-tree-row"
                    data-selected={page.id === activePageId ? 'true' : 'false'}
                    onClick={() => {
                      void setActivePage(page.id);
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 600 }}>{page.name}</div>
                      <div style={{ fontSize: 11, color: 'var(--yc-text-muted)' }}>
                        {page.slug}
                      </div>
                    </div>
                    {pages.length > 1 ? (
                      <button
                        type="button"
                        title="Delete page"
                        style={{
                          background: 'none',
                          border: 'none',
                          color: 'var(--yc-text-muted)',
                          cursor: 'pointer',
                        }}
                        onClick={(e) => {
                          e.stopPropagation();
                          void deletePage(page.id);
                        }}
                      >
                        <Trash2 size={12} />
                      </button>
                    ) : null}
                  </div>
                ))}
              </div>
            </div>

            <form onSubmit={handleCreatePage}>
              <div className="ycode-section-title">New Page</div>
              <div className="ycode-field">
                <input
                  className="ycode-input"
                  placeholder="Page name (e.g. Pricing)"
                  value={newPageName}
                  onChange={(e) => setNewPageName(e.target.value)}
                />
              </div>
              <div className="ycode-field">
                <input
                  className="ycode-input"
                  placeholder="/pricing (optional)"
                  value={newPageSlug}
                  onChange={(e) => setNewPageSlug(e.target.value)}
                />
              </div>
              <button
                type="submit"
                className="ycode-btn ycode-btn-primary"
                style={{ width: '100%' }}
              >
                Create Page
              </button>
            </form>
          </div>
        ) : null}

        {pluginTabs.map((tab) => {
          if (leftTab !== tab.id) return null;
          const Comp = tab.component;
          return (
            <Comp
              key={`${tab.pluginId}:${tab.id}`}
              api={api}
              selectedLayer={selectedLayer}
              activePage={activePage}
              pluginId={tab.pluginId}
            />
          );
        })}
      </div>
    </aside>
  );
}
