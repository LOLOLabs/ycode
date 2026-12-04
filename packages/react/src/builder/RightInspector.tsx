import React from 'react';
import { Palette, Sliders } from 'lucide-react';
import { getLayerClassesString, getLayerText } from '@lololabs/ycode-core';
import type { BlockPropField, Layer } from '@lololabs/ycode-core';
import { useYcodeBuilderApi, useYcodePlugins, useYcodeStore } from '../context/YcodeProvider';

const QUICK_DISPLAY_CLASSES = ['block', 'flex', 'grid', 'inline-flex', 'hidden'] as const;

function swapClassToken(classes: string, groupPrefixes: string[], nextToken: string): string {
  const tokens = classes
    .split(/\s+/)
    .map((t) => t.trim())
    .filter(Boolean)
    .filter((t) => !groupPrefixes.some((p) => t === p || t.startsWith(p)));
  if (nextToken) tokens.push(nextToken);
  return tokens.join(' ');
}

function BlockPropInput({
  propKey,
  field,
  value,
  onChange,
}: {
  propKey: string;
  field: BlockPropField;
  value: unknown;
  onChange: (next: unknown) => void;
}) {
  if (field.type === 'boolean') {
    return (
      <label
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          cursor: 'pointer',
        }}
      >
        <span className="ycode-label" style={{ margin: 0 }}>
          {field.label}
        </span>
        <input
          type="checkbox"
          checked={Boolean(value ?? field.defaultValue)}
          onChange={(e) => onChange(e.target.checked)}
        />
      </label>
    );
  }

  if (field.type === 'select' && field.options) {
    return (
      <div className="ycode-field">
        <label className="ycode-label" htmlFor={`prop-${propKey}`}>
          {field.label}
        </label>
        <select
          id={`prop-${propKey}`}
          className="ycode-select"
          value={String(value ?? field.defaultValue ?? '')}
          onChange={(e) => onChange(e.target.value)}
        >
          {field.options.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>
    );
  }

  if (field.type === 'textarea' || field.type === 'json') {
    const strVal =
      field.type === 'json' && typeof value !== 'string'
        ? JSON.stringify(value ?? field.defaultValue ?? {}, null, 2)
        : String(value ?? field.defaultValue ?? '');

    return (
      <div className="ycode-field">
        <label className="ycode-label" htmlFor={`prop-${propKey}`}>
          {field.label}
        </label>
        <textarea
          id={`prop-${propKey}`}
          className="ycode-textarea"
          value={strVal}
          onChange={(e) => {
            if (field.type === 'json') {
              try {
                onChange(JSON.parse(e.target.value));
              } catch {
                // Allow partial JSON while typing
              }
            } else {
              onChange(e.target.value);
            }
          }}
        />
      </div>
    );
  }

  return (
    <div className="ycode-field">
      <label className="ycode-label" htmlFor={`prop-${propKey}`}>
        {field.label}
      </label>
      <input
        id={`prop-${propKey}`}
        className="ycode-input"
        type={field.type === 'number' ? 'number' : field.type === 'color' ? 'color' : 'text'}
        value={String(value ?? field.defaultValue ?? '')}
        onChange={(e) =>
          onChange(field.type === 'number' ? Number(e.target.value) : e.target.value)
        }
      />
    </div>
  );
}

export function RightInspector() {
  const api = useYcodeBuilderApi();
  const { plugins, blocks } = useYcodePlugins();
  const pages = useYcodeStore((s) => s.pages);
  const activePageId = useYcodeStore((s) => s.activePageId);
  const rightTab = useYcodeStore((s) => s.rightTab);
  const setRightTab = useYcodeStore((s) => s.setRightTab);
  const updateLayer = useYcodeStore((s) => s.updateLayer);
  const updateLayerClasses = useYcodeStore((s) => s.updateLayerClasses);
  const updateLayerText = useYcodeStore((s) => s.updateLayerText);
  const updateLayerBlockProps = useYcodeStore((s) => s.updateLayerBlockProps);

  const activePage = pages.find((p) => p.id === activePageId) ?? null;
  const selectedLayer: Layer | null = api.getSelectedLayer();

  const pluginTabs = plugins.flatMap((plugin) =>
    (plugin.client?.slots?.rightSidebarTabs ?? []).map((tab) => ({
      ...tab,
      pluginId: plugin.id,
    })),
  );

  const inspectorSections = plugins.flatMap((plugin) =>
    (plugin.client?.slots?.inspectorSections ?? []).map((section) => ({
      ...section,
      pluginId: plugin.id,
    })),
  );

  const blockDef = selectedLayer?.blockType
    ? blocks.find((b) => b.type === selectedLayer.blockType)
    : undefined;

  const classesStr = selectedLayer ? getLayerClassesString(selectedLayer) : '';
  const textValue = selectedLayer ? getLayerText(selectedLayer) : '';

  return (
    <aside className="ycode-inspector">
      <div className="ycode-tabs">
        <button
          type="button"
          className="ycode-tab"
          data-active={rightTab === 'design' ? 'true' : 'false'}
          onClick={() => setRightTab('design')}
        >
          <Palette size={13} />
          <span>Design</span>
        </button>
        <button
          type="button"
          className="ycode-tab"
          data-active={rightTab === 'settings' ? 'true' : 'false'}
          onClick={() => setRightTab('settings')}
        >
          <Sliders size={13} />
          <span>Settings</span>
        </button>

        {pluginTabs.map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={`${tab.pluginId}:${tab.id}`}
              type="button"
              className="ycode-tab"
              data-active={rightTab === tab.id ? 'true' : 'false'}
              onClick={() => setRightTab(tab.id)}
            >
              {Icon ? <Icon className="ycode-icon" /> : null}
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      <div className="ycode-panel-body">
        {(rightTab === 'design' || rightTab === 'settings') && !selectedLayer ? (
          <div style={{ color: 'var(--yc-text-muted)', padding: '24px 8px', textAlign: 'center' }}>
            Select any element on the canvas or layer tree to inspect and edit its styles and properties.
          </div>
        ) : null}

        {rightTab === 'design' && selectedLayer ? (
          <div>
            <div className="ycode-section">
              <div className="ycode-section-title">Selected Layer</div>
              <div style={{ fontWeight: 600 }}>
                {selectedLayer.customName || selectedLayer.blockType || selectedLayer.name}
              </div>
              <div style={{ fontSize: 11, color: 'var(--yc-text-muted)' }}>
                #{selectedLayer.id}
              </div>
            </div>

            <div className="ycode-section">
              <div className="ycode-section-title">Layout</div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                {QUICK_DISPLAY_CLASSES.map((disp) => {
                  const active = classesStr.split(/\s+/).includes(disp);
                  return (
                    <button
                      key={disp}
                      type="button"
                      className={`ycode-btn ${active ? 'ycode-btn-primary' : ''}`}
                      onClick={() =>
                        updateLayerClasses(
                          selectedLayer.id,
                          swapClassToken(classesStr, ['block', 'flex', 'grid', 'inline-flex', 'hidden'], disp),
                        )
                      }
                    >
                      {disp}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="ycode-section">
              <div className="ycode-section-title">Quick Spacing &amp; Typography</div>
              <div className="ycode-grid-2">
                <div className="ycode-field">
                  <label className="ycode-label">Padding</label>
                  <select
                    className="ycode-select"
                    value=""
                    onChange={(e) => {
                      if (!e.target.value) return;
                      updateLayerClasses(
                        selectedLayer.id,
                        swapClassToken(classesStr, ['p-'], e.target.value),
                      );
                    }}
                  >
                    <option value="">Set padding...</option>
                    <option value="p-0">p-0 (None)</option>
                    <option value="p-4">p-4 (16px)</option>
                    <option value="p-6">p-6 (24px)</option>
                    <option value="p-8">p-8 (32px)</option>
                    <option value="p-12">p-12 (48px)</option>
                  </select>
                </div>

                <div className="ycode-field">
                  <label className="ycode-label">Text Size</label>
                  <select
                    className="ycode-select"
                    value=""
                    onChange={(e) => {
                      if (!e.target.value) return;
                      updateLayerClasses(
                        selectedLayer.id,
                        swapClassToken(
                          classesStr,
                          ['text-xs', 'text-sm', 'text-base', 'text-lg', 'text-xl', 'text-2xl', 'text-3xl', 'text-4xl'],
                          e.target.value,
                        ),
                      );
                    }}
                  >
                    <option value="">Set size...</option>
                    <option value="text-sm">text-sm</option>
                    <option value="text-base">text-base</option>
                    <option value="text-lg">text-lg</option>
                    <option value="text-2xl">text-2xl</option>
                    <option value="text-4xl">text-4xl</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="ycode-section">
              <div className="ycode-section-title">Tailwind Classes</div>
              <textarea
                className="ycode-textarea"
                value={classesStr}
                onChange={(e) => updateLayerClasses(selectedLayer.id, e.target.value)}
                placeholder="e.g. px-6 py-4 rounded-xl bg-slate-900 text-white"
              />
            </div>

            {inspectorSections
              .filter((sec) => !sec.match || sec.match(selectedLayer))
              .map((sec) => {
                const Comp = sec.component;
                return (
                  <div key={`${sec.pluginId}:${sec.id}`} className="ycode-section">
                    <div className="ycode-section-title">{sec.title}</div>
                    <Comp
                      api={api}
                      selectedLayer={selectedLayer}
                      activePage={activePage}
                      pluginId={sec.pluginId}
                    />
                  </div>
                );
              })}
          </div>
        ) : null}

        {rightTab === 'settings' && selectedLayer ? (
          <div>
            <div className="ycode-section">
              <div className="ycode-section-title">Element Identity</div>
              <div className="ycode-field">
                <label className="ycode-label">Layer Name</label>
                <input
                  className="ycode-input"
                  value={selectedLayer.customName ?? ''}
                  placeholder={selectedLayer.name}
                  onChange={(e) => updateLayer(selectedLayer.id, { customName: e.target.value })}
                />
              </div>
              <div className="ycode-field">
                <label className="ycode-label">HTML Tag</label>
                <input
                  className="ycode-input"
                  value={selectedLayer.settings?.tag ?? ''}
                  placeholder="auto"
                  onChange={(e) =>
                    updateLayer(selectedLayer.id, {
                      settings: { ...(selectedLayer.settings ?? {}), tag: e.target.value || undefined },
                    })
                  }
                />
              </div>
            </div>

            {!selectedLayer.children?.length && !selectedLayer.blockType ? (
              <div className="ycode-section">
                <div className="ycode-section-title">Content</div>
                <div className="ycode-field">
                  <label className="ycode-label">Text</label>
                  <textarea
                    className="ycode-textarea"
                    value={textValue}
                    onChange={(e) => updateLayerText(selectedLayer.id, e.target.value)}
                  />
                </div>
              </div>
            ) : null}

            {blockDef?.propsSchema ? (
              <div className="ycode-section">
                <div className="ycode-section-title">{blockDef.label} Props</div>
                {Object.entries(blockDef.propsSchema).map(([propKey, field]) => (
                  <BlockPropInput
                    key={propKey}
                    propKey={propKey}
                    field={field}
                    value={selectedLayer.blockProps?.[propKey]}
                    onChange={(nextVal) =>
                      updateLayerBlockProps(selectedLayer.id, { [propKey]: nextVal })
                    }
                  />
                ))}
              </div>
            ) : null}
          </div>
        ) : null}

        {pluginTabs.map((tab) => {
          if (rightTab !== tab.id) return null;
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
