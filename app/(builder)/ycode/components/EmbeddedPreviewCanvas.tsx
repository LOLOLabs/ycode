'use client';

import React, { useEffect, useRef, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import LayerRenderer from '@/components/LayerRenderer';
import { getCanvasIframeHtml } from '@/lib/canvas-utils';
import { loadSwiperCss } from '@/lib/slider-utils';
import { useColorVariablesStore } from '@/stores/useColorVariablesStore';
import { useFontsStore } from '@/stores/useFontsStore';
import type { Layer } from '@/types';

interface EmbeddedPreviewCanvasProps {
  iframeRef: React.RefObject<HTMLIFrameElement | null>;
  layers: Layer[];
  pageId: string;
  generatedCss?: string;
  onReady?: () => void;
}

/**
 * In-memory Preview renderer used when Ycode Studio is embedded in a host app.
 * Uses a blank isolated iframe (`about:blank`) with `ReactDOM.createRoot` instead
 * of navigating `<iframe src="/ycode/preview">`, preventing host 404 or recursive studio loads.
 */
export default function EmbeddedPreviewCanvas({
  iframeRef,
  layers,
  pageId,
  generatedCss = '',
  onReady,
}: EmbeddedPreviewCanvasProps) {
  const rootRef = useRef<Root | null>(null);
  const [ready, setReady] = useState(false);

  const fontsCss = useFontsStore((state) => state.fontsCss);
  const injectFontsCss = useFontsStore((state) => state.injectFontsCss);
  const colorVarCss = useColorVariablesStore((state) => state.generateCssDeclarations());

  useEffect(() => {
    const iframe = iframeRef.current;
    if (!iframe || rootRef.current) return;

    const doc = iframe.contentDocument;
    if (!doc) return;

    doc.open();
    doc.write(getCanvasIframeHtml('preview-mount'));
    doc.close();
    loadSwiperCss(doc);

    const timer = setTimeout(() => {
      if (rootRef.current) return;
      const mountPoint = doc.getElementById('preview-mount');
      if (mountPoint) {
        rootRef.current = createRoot(mountPoint);
        setReady(true);
        onReady?.();
      }
    }, 60);

    return () => {
      clearTimeout(timer);
      const rootToUnmount = rootRef.current;
      rootRef.current = null;
      setReady(false);
      if (rootToUnmount) {
        requestAnimationFrame(() => {
          try {
            rootToUnmount.unmount();
          } catch {
            // Ignore unmount race on teardown
          }
        });
      }
    };
  }, [iframeRef, onReady]);

  useEffect(() => {
    if (!ready || !iframeRef.current) return;
    const doc = iframeRef.current.contentDocument;
    if (!doc) return;
    injectFontsCss(doc);
  }, [ready, iframeRef, fontsCss, injectFontsCss]);

  useEffect(() => {
    if (!ready || !iframeRef.current) return;
    const doc = iframeRef.current.contentDocument;
    if (!doc) return;

    const STYLE_ID = 'ycode-color-vars';
    let styleEl = doc.getElementById(STYLE_ID) as HTMLStyleElement | null;
    if (!styleEl) {
      styleEl = doc.createElement('style');
      styleEl.id = STYLE_ID;
      doc.head.appendChild(styleEl);
    }
    styleEl.textContent = colorVarCss;
  }, [ready, iframeRef, colorVarCss]);

  useEffect(() => {
    if (!ready || !iframeRef.current) return;
    const doc = iframeRef.current.contentDocument;
    if (!doc) return;

    const STYLE_ID = 'ycode-preview-styles';
    let styleEl = doc.getElementById(STYLE_ID) as HTMLStyleElement | null;
    if (!generatedCss) {
      styleEl?.remove();
      return;
    }
    if (!styleEl) {
      styleEl = doc.createElement('style');
      styleEl.id = STYLE_ID;
      doc.head.prepend(styleEl);
    }
    styleEl.textContent = generatedCss;
  }, [ready, iframeRef, generatedCss]);

  useEffect(() => {
    if (!ready || !iframeRef.current) return;
    const doc = iframeRef.current.contentDocument;
    if (!doc) return;

    const blockNav = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      const anchor = target?.closest?.('a[href], area[href]') as HTMLAnchorElement | null;
      const href = anchor?.getAttribute('href') ?? '';
      if (anchor && !href.startsWith('#')) {
        e.preventDefault();
      }
    };

    const blockSubmit = (e: Event) => {
      e.preventDefault();
    };

    doc.addEventListener('click', blockNav, true);
    doc.addEventListener('auxclick', blockNav, true);
    doc.addEventListener('submit', blockSubmit, true);
    return () => {
      doc.removeEventListener('click', blockNav, true);
      doc.removeEventListener('auxclick', blockNav, true);
      doc.removeEventListener('submit', blockSubmit, true);
    };
  }, [ready, iframeRef]);

  useEffect(() => {
    if (!ready || !rootRef.current) return;
    rootRef.current.render(
      <LayerRenderer
        layers={layers}
        isEditMode={false}
        isPreview={true}
        pageId={pageId}
      />,
    );
  }, [ready, layers, pageId]);

  return (
    <iframe
      ref={iframeRef}
      className="w-full h-full border-0 bg-white"
      title="Preview"
      tabIndex={-1}
    />
  );
}
