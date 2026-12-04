import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { YcodeRenderer } from '../renderer/YcodeRenderer';
import { useYcodeBuilderApi, useYcodePlugins, useYcodeStore } from '../context/YcodeProvider';

const BREAKPOINT_WIDTHS = {
  desktop: '100%',
  tablet: '768px',
  mobile: '390px',
} as const;

const IFRAME_HTML = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <script src="https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4"></script>
  <style>
    html, body { margin: 0; padding: 0; min-height: 100%; background: #ffffff; }
    [data-ycode-selected="true"] {
      outline: 2px solid #6366f1 !important;
      outline-offset: -1px;
    }
    [data-ycode-hovered="true"] {
      outline: 1px dashed #818cf8 !important;
      outline-offset: -1px;
    }
  </style>
</head>
<body>
  <div id="ycode-canvas-root"></div>
</body>
</html>`;

export function IframeCanvas() {
  const api = useYcodeBuilderApi();
  const { plugins, blockRenderers } = useYcodePlugins();
  const pages = useYcodeStore((s) => s.pages);
  const activePageId = useYcodeStore((s) => s.activePageId);
  const pageLayers = useYcodeStore((s) => s.pageLayers);
  const selectedLayerId = useYcodeStore((s) => s.selectedLayerId);
  const hoveredLayerId = useYcodeStore((s) => s.hoveredLayerId);
  const breakpoint = useYcodeStore((s) => s.breakpoint);
  const previewMode = useYcodeStore((s) => s.previewMode);
  const selectLayer = useYcodeStore((s) => s.selectLayer);
  const hoverLayer = useYcodeStore((s) => s.hoverLayer);
  const updateLayerText = useYcodeStore((s) => s.updateLayerText);

  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const rootRef = useRef<Root | null>(null);
  const [iframeReady, setIframeReady] = useState(false);

  const currentPageLayers = pageLayers[activePageId];
  const layers = useMemo(() => currentPageLayers?.layers ?? [], [currentPageLayers?.layers]);
  const activePage = pages.find((p) => p.id === activePageId) ?? null;
  const selectedLayer = api.getSelectedLayer();

  useEffect(() => {
    const iframe = iframeRef.current;
    if (!iframe) return;

    const handleLoad = () => {
      const doc = iframe.contentDocument;
      if (!doc) return;
      const mount = doc.getElementById('ycode-canvas-root');
      if (!mount) return;
      if (rootRef.current) {
        rootRef.current.unmount();
      }
      rootRef.current = createRoot(mount);
      setIframeReady(true);
    };

    iframe.addEventListener('load', handleLoad);
    iframe.srcdoc = IFRAME_HTML;

    return () => {
      iframe.removeEventListener('load', handleLoad);
      setIframeReady(false);
      if (rootRef.current) {
        rootRef.current.unmount();
        rootRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!iframeReady || !rootRef.current) return;
    rootRef.current.render(
      <YcodeRenderer
        layers={layers}
        blocks={blockRenderers}
        generatedCss={currentPageLayers?.generated_css}
        isEditing={!previewMode}
        selectedLayerId={selectedLayerId}
        hoveredLayerId={hoveredLayerId}
        onSelectLayer={selectLayer}
        onHoverLayer={hoverLayer}
        onInlineTextChange={updateLayerText}
      />,
    );
  }, [
    iframeReady,
    layers,
    blockRenderers,
    currentPageLayers?.generated_css,
    previewMode,
    selectedLayerId,
    hoveredLayerId,
    selectLayer,
    hoverLayer,
    updateLayerText,
  ]);

  return (
    <main className="ycode-canvas-stage">
      <div
        className="ycode-canvas-frame-wrap"
        style={{ width: BREAKPOINT_WIDTHS[breakpoint], maxWidth: '100%' }}
      >
        <iframe
          ref={iframeRef}
          title="Ycode Visual Canvas"
          className="ycode-canvas-iframe"
        />
      </div>

      {plugins.flatMap((plugin) =>
        (plugin.client?.slots?.canvasOverlays ?? []).map((overlay) => {
          const Comp = overlay.component;
          return (
            <Comp
              key={`${plugin.id}:${overlay.id}`}
              api={api}
              selectedLayer={selectedLayer}
              activePage={activePage}
              pluginId={plugin.id}
            />
          );
        }),
      )}
    </main>
  );
}
