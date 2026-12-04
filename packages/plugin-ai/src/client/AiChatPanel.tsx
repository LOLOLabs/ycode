import React, { useEffect, useRef, useState } from 'react';
import { Bot, RotateCcw, Send, Square, Wrench } from 'lucide-react';
import { useYcodeClient } from '@lololabs/ycode-react';
import type { YcodeSlotProps } from '@lololabs/ycode-react';
import type { AgentMessage, AiModelOption, RuntimeEvent } from '../types';

interface ChatEntry {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  tools?: Array<{ name: string; ok?: boolean }>;
  canUndo?: boolean;
}

export function AiChatPanel({ api, selectedLayer, activePage }: YcodeSlotProps) {
  const client = useYcodeClient();
  const [models, setModels] = useState<AiModelOption[]>([]);
  const [selectedModel, setSelectedModel] = useState<string>('');
  const [configured, setConfigured] = useState<boolean>(true);
  const [input, setInput] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [entries, setEntries] = useState<ChatEntry[]>([]);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!client) {
      setConfigured(false);
      return;
    }
    let cancelled = false;
    client
      .requestJson<{ configured: boolean; models: AiModelOption[] }>('/ai/status')
      .then((res) => {
        if (cancelled) return;
        setConfigured(res.configured);
        setModels(res.models ?? []);
        if (res.models?.length && !selectedModel) {
          setSelectedModel(res.models[0].id);
        }
      })
      .catch(() => {
        if (!cancelled) setConfigured(false);
      });
    return () => {
      cancelled = true;
    };
  }, [client, selectedModel]);

  const handleStop = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setIsStreaming(false);
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const prompt = input.trim();
    if (!prompt || isStreaming || !client) return;

    const userEntry: ChatEntry = { id: `u_${Date.now()}`, role: 'user', text: prompt };
    const assistantId = `a_${Date.now() + 1}`;
    const nextHistory = [...entries, userEntry];
    setEntries([...nextHistory, { id: assistantId, role: 'assistant', text: '', tools: [] }]);
    setInput('');
    setIsStreaming(true);

    const historyMessages: AgentMessage[] = nextHistory.map((item) => ({
      role: item.role,
      content: [{ type: 'text', text: item.text }],
    }));

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      for await (const event of client.streamSse<RuntimeEvent>(
        '/ai/chat',
        {
          messages: historyMessages,
          pageId: activePage?.id ?? null,
          selectedLayerId: selectedLayer?.id ?? null,
          model: selectedModel || undefined,
        },
        controller.signal,
      )) {
        if (event.type === 'text') {
          setEntries((prev) =>
            prev.map((item) =>
              item.id === assistantId ? { ...item, text: item.text + event.text } : item,
            ),
          );
        } else if (event.type === 'tool_call') {
          setEntries((prev) =>
            prev.map((item) =>
              item.id === assistantId
                ? { ...item, tools: [...(item.tools ?? []), { name: event.name }] }
                : item,
            ),
          );
        } else if (event.type === 'tool_result') {
          setEntries((prev) =>
            prev.map((item) =>
              item.id === assistantId
                ? {
                  ...item,
                  tools: (item.tools ?? []).map((t) =>
                    t.name === event.name && t.ok === undefined ? { ...t, ok: event.ok } : t,
                  ),
                }
                : item,
            ),
          );
        } else if (event.type === 'page_changed') {
          api.applyExternalPageChange(event.pageId, event.layers, event.layersBefore);
          if (event.layersBefore) {
            setEntries((prev) =>
              prev.map((item) => (item.id === assistantId ? { ...item, canUndo: true } : item)),
            );
          }
        } else if (event.type === 'error') {
          setEntries((prev) =>
            prev.map((item) =>
              item.id === assistantId
                ? { ...item, text: item.text || `Error: ${event.message}` }
                : item,
            ),
          );
        }
      }
    } catch (err) {
      if (!controller.signal.aborted) {
        const msg = err instanceof Error ? err.message : 'Failed to run AI agent';
        setEntries((prev) =>
          prev.map((item) => (item.id === assistantId ? { ...item, text: msg } : item)),
        );
      }
    } finally {
      abortRef.current = null;
      setIsStreaming(false);
    }
  };

  if (!client) {
    return (
      <div style={{ color: 'var(--yc-text-muted)', fontSize: 12, padding: 8 }}>
        AI Agent requires an API endpoint (`apiBasePath`) on `&lt;YcodeProvider&gt;` or use `runYcodeAgent()` headlessly on the server.
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', gap: 10 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600 }}>
          <Bot size={15} />
          <span>AI Builder</span>
        </div>
        {models.length > 0 ? (
          <select
            className="ycode-select"
            style={{ width: 150 }}
            value={selectedModel}
            onChange={(e) => setSelectedModel(e.target.value)}
          >
            {models.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </select>
        ) : null}
      </div>

      {!configured ? (
        <div
          style={{
            padding: 8,
            borderRadius: 6,
            border: '1px solid var(--yc-border)',
            background: 'var(--yc-surface-elevated)',
            fontSize: 12,
            color: 'var(--yc-text-muted)',
          }}
        >
          No LLM provider key detected yet. Set an API key or pass `resolveProvider()` to `aiPlugin()`.
        </div>
      ) : null}

      {selectedLayer ? (
        <div className="ycode-badge">
          Context: {selectedLayer.customName || selectedLayer.blockType || selectedLayer.name}
        </div>
      ) : null}

      <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 8 }}>
        {entries.length === 0 ? (
          <div style={{ color: 'var(--yc-text-muted)', fontSize: 12 }}>
            Ask the AI Agent to design sections, update styles, or insert custom plugin blocks.
          </div>
        ) : null}

        {entries.map((entry) => (
          <div
            key={entry.id}
            style={{
              padding: '8px 10px',
              borderRadius: 8,
              background:
                entry.role === 'user' ? 'var(--yc-selected)' : 'var(--yc-surface-elevated)',
              border: '1px solid var(--yc-border)',
              fontSize: 12,
              whiteSpace: 'pre-wrap',
            }}
          >
            {entry.tools && entry.tools.length > 0 ? (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginBottom: 6 }}>
                {entry.tools.map((t, idx) => (
                  <span key={`${t.name}_${idx}`} className="ycode-badge">
                    <Wrench size={10} style={{ marginRight: 4 }} />
                    {t.name}
                    {t.ok === true ? ' ✓' : t.ok === false ? ' ✕' : '...'}
                  </span>
                ))}
              </div>
            ) : null}

            <div>{entry.text || (isStreaming && entry.role === 'assistant' ? 'Thinking...' : '')}</div>

            {entry.canUndo ? (
              <button
                type="button"
                className="ycode-btn"
                style={{ marginTop: 8, height: 26, fontSize: 11 }}
                onClick={() => api.undoLastAiTurn()}
              >
                <RotateCcw size={11} />
                <span>Undo AI Changes</span>
              </button>
            ) : null}
          </div>
        ))}
      </div>

      <form onSubmit={handleSend} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <textarea
          className="ycode-textarea"
          placeholder="Describe what you want to build or edit..."
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              void handleSend(e);
            }
          }}
        />
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6 }}>
          {isStreaming ? (
            <button
              type="button"
              className="ycode-btn"
              onClick={handleStop}
            >
              <Square size={12} />
              <span>Stop</span>
            </button>
          ) : (
            <button
              type="submit"
              className="ycode-btn ycode-btn-primary"
              disabled={!input.trim()}
            >
              <Send size={12} />
              <span>Send</span>
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
