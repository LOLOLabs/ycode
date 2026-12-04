import React from 'react';
import {
  YcodeProvider,
  useYcodeBuilderApi,
  useYcodeContext,
  useYcodePlugins,
  useYcodeStore,
} from '../context/YcodeProvider';
import type { YcodeProviderProps } from '../context/YcodeProvider';
import { TopBar } from './TopBar';
import { LeftSidebar } from './LeftSidebar';
import { IframeCanvas } from './IframeCanvas';
import { RightInspector } from './RightInspector';

export interface YcodeBuilderProps extends Omit<YcodeProviderProps, 'children'> {
  theme?: 'dark' | 'light' | 'system';
  className?: string;
  style?: React.CSSProperties;
}

function resolveTheme(theme: 'dark' | 'light' | 'system'): 'dark' | 'light' {
  if (theme !== 'system') return theme;
  if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: light)').matches) {
    return 'light';
  }
  return 'dark';
}

function YcodeBuilderShell({
  theme = 'dark',
  className,
  style,
}: Pick<YcodeBuilderProps, 'theme' | 'className' | 'style'>) {
  const api = useYcodeBuilderApi();
  const { plugins } = useYcodePlugins();
  const pages = useYcodeStore((s) => s.pages);
  const activePageId = useYcodeStore((s) => s.activePageId);
  const error = useYcodeStore((s) => s.error);

  const activePage = pages.find((p) => p.id === activePageId) ?? null;
  const selectedLayer = api.getSelectedLayer();

  return (
    <div
      className={className ? `ycode-builder ${className}` : 'ycode-builder'}
      data-theme={resolveTheme(theme)}
      style={style}
    >
      <TopBar />

      {error ? (
        <div
          style={{
            padding: '6px 12px',
            background: 'rgba(239, 68, 68, 0.15)',
            color: '#fca5a5',
            borderBottom: '1px solid var(--yc-border)',
            fontSize: 12,
          }}
        >
          {error}
        </div>
      ) : null}

      <div className="ycode-workspace">
        <LeftSidebar />
        <IframeCanvas />
        <RightInspector />
      </div>

      {plugins.flatMap((plugin) =>
        (plugin.client?.slots?.modals ?? []).map((modal) => {
          const Comp = modal.component;
          return (
            <Comp
              key={`${plugin.id}:${modal.id}`}
              api={api}
              selectedLayer={selectedLayer}
              activePage={activePage}
              pluginId={plugin.id}
            />
          );
        }),
      )}
    </div>
  );
}

/**
 * Full-featured visual website builder.
 * Works either nested inside `<YcodeProvider>` or standalone with provider props directly.
 */
export function YcodeBuilder({
  theme = 'dark',
  className,
  style,
  ...providerProps
}: YcodeBuilderProps) {
  let hasProvider = true;
  try {
    useYcodeContext();
  } catch {
    hasProvider = false;
  }

  if (hasProvider) {
    return (
      <YcodeBuilderShell
        theme={theme}
        className={className}
        style={style}
      />
    );
  }

  return (
    <YcodeProvider {...providerProps}>
      <YcodeBuilderShell
        theme={theme}
        className={className}
        style={style}
      />
    </YcodeProvider>
  );
}
