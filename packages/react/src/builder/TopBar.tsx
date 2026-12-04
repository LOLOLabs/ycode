import React from 'react';
import {
  Eye,
  EyeOff,
  Monitor,
  Redo2,
  Rocket,
  Save,
  Smartphone,
  Tablet,
  Undo2,
} from 'lucide-react';
import { useYcodeBuilderApi, useYcodePlugins, useYcodeStore } from '../context/YcodeProvider';

export function TopBar() {
  const api = useYcodeBuilderApi();
  const { plugins } = useYcodePlugins();
  const pages = useYcodeStore((s) => s.pages);
  const activePageId = useYcodeStore((s) => s.activePageId);
  const breakpoint = useYcodeStore((s) => s.breakpoint);
  const previewMode = useYcodeStore((s) => s.previewMode);
  const isDirty = useYcodeStore((s) => s.isDirty);
  const isSaving = useYcodeStore((s) => s.isSaving);
  const isPublishing = useYcodeStore((s) => s.isPublishing);
  const canUndo = useYcodeStore((s) => s.history.past.length > 0);
  const canRedo = useYcodeStore((s) => s.history.future.length > 0);
  const setActivePage = useYcodeStore((s) => s.setActivePage);
  const setBreakpoint = useYcodeStore((s) => s.setBreakpoint);
  const setPreviewMode = useYcodeStore((s) => s.setPreviewMode);
  const undo = useYcodeStore((s) => s.undo);
  const redo = useYcodeStore((s) => s.redo);
  const saveActivePage = useYcodeStore((s) => s.saveActivePage);
  const publishActivePage = useYcodeStore((s) => s.publishActivePage);

  const activePage = pages.find((p) => p.id === activePageId) ?? null;
  const selectedLayer = api.getSelectedLayer();

  return (
    <header className="ycode-topbar">
      <div className="ycode-topbar-group">
        <span style={{ fontWeight: 700, letterSpacing: '-0.02em', marginRight: 6 }}>
          Ycode
        </span>
        <select
          className="ycode-select"
          style={{ width: 170 }}
          value={activePageId}
          onChange={(e) => {
            void setActivePage(e.target.value);
          }}
        >
          {pages.map((page) => (
            <option key={page.id} value={page.id}>
              {page.name} ({page.slug})
            </option>
          ))}
        </select>

        {plugins.flatMap((plugin) =>
          (plugin.client?.slots?.toolbarLeft ?? []).map((ext) => {
            const Comp = ext.component;
            return (
              <Comp
                key={`${plugin.id}:${ext.id}`}
                api={api}
                selectedLayer={selectedLayer}
                activePage={activePage}
                pluginId={plugin.id}
              />
            );
          }),
        )}
      </div>

      <div className="ycode-topbar-group">
        <button
          type="button"
          className={`ycode-btn ycode-btn-icon ${breakpoint === 'desktop' ? 'ycode-btn-primary' : ''}`}
          title="Desktop"
          onClick={() => setBreakpoint('desktop')}
        >
          <Monitor size={14} />
        </button>
        <button
          type="button"
          className={`ycode-btn ycode-btn-icon ${breakpoint === 'tablet' ? 'ycode-btn-primary' : ''}`}
          title="Tablet"
          onClick={() => setBreakpoint('tablet')}
        >
          <Tablet size={14} />
        </button>
        <button
          type="button"
          className={`ycode-btn ycode-btn-icon ${breakpoint === 'mobile' ? 'ycode-btn-primary' : ''}`}
          title="Mobile"
          onClick={() => setBreakpoint('mobile')}
        >
          <Smartphone size={14} />
        </button>
      </div>

      <div className="ycode-topbar-group">
        <button
          type="button"
          className="ycode-btn ycode-btn-icon"
          title="Undo"
          disabled={!canUndo}
          onClick={undo}
        >
          <Undo2 size={14} />
        </button>
        <button
          type="button"
          className="ycode-btn ycode-btn-icon"
          title="Redo"
          disabled={!canRedo}
          onClick={redo}
        >
          <Redo2 size={14} />
        </button>

        {plugins.flatMap((plugin) =>
          (plugin.client?.slots?.toolbarRight ?? []).map((ext) => {
            const Comp = ext.component;
            return (
              <Comp
                key={`${plugin.id}:${ext.id}`}
                api={api}
                selectedLayer={selectedLayer}
                activePage={activePage}
                pluginId={plugin.id}
              />
            );
          }),
        )}

        <button
          type="button"
          className={`ycode-btn ${previewMode ? 'ycode-btn-primary' : ''}`}
          onClick={() => setPreviewMode(!previewMode)}
        >
          {previewMode ? <EyeOff size={14} /> : <Eye size={14} />}
          <span>{previewMode ? 'Edit' : 'Preview'}</span>
        </button>

        <button
          type="button"
          className="ycode-btn"
          disabled={isSaving}
          onClick={() => {
            void saveActivePage();
          }}
        >
          <Save size={14} />
          <span>{isSaving ? 'Saving...' : isDirty ? 'Save*' : 'Saved'}</span>
        </button>

        <button
          type="button"
          className="ycode-btn ycode-btn-primary"
          disabled={isPublishing}
          onClick={() => {
            void publishActivePage();
          }}
        >
          <Rocket size={14} />
          <span>{isPublishing ? 'Publishing...' : 'Publish'}</span>
        </button>
      </div>
    </header>
  );
}
