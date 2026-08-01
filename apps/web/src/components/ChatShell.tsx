'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ApiClient } from '@/lib/api';
import { useAuthStore } from '@/stores/auth';
import { useChatStore } from '@/stores/chat';
import { MessageBubble } from '@/components/MessageBubble';

export function ChatShell() {
  const router = useRouter();
  const { accessToken, email, role, clear } = useAuthStore();
  const {
    conversationId,
    conversations,
    messages,
    streaming,
    setConversations,
    setConversationId,
    setMessages,
    appendMessage,
    updateLastAssistant,
    setStreaming,
    resetActive,
  } = useChatStore();
  const [input, setInput] = useState('');
  const [search, setSearch] = useState('');
  const bottomRef = useRef<HTMLDivElement>(null);

  const api = useMemo(() => new ApiClient(() => useAuthStore.getState().accessToken), []);

  useEffect(() => {
    if (!accessToken) {
      router.replace('/login');
      return;
    }
    void loadConversations();
  }, [accessToken]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streaming]);

  async function loadConversations() {
    const data = await api.request<{ items: Array<{ id: string; title: string; updated_at: string }> }>(
      '/api/chat/conversations',
    );
    setConversations(data.items);
  }

  async function openConversation(id: string) {
    setConversationId(id);
    const data = await api.request<{
      items: Array<{ id: string; role: 'user' | 'assistant' | 'system'; content: string; metadata?: { source?: string } }>;
    }>(`/api/chat/conversations/${id}/messages`);
    setMessages(
      data.items.map((m) => ({
        id: m.id,
        role: m.role,
        content: m.content,
        source: m.metadata?.source === 'custom_response' ? 'custom_response' : 'llm',
      })),
    );
  }

  async function sendMessage() {
    const text = input.trim();
    if (!text || streaming) return;
    setInput('');
    appendMessage({ id: crypto.randomUUID(), role: 'user', content: text });
    appendMessage({ id: crypto.randomUUID(), role: 'assistant', content: '' });
    setStreaming(true);

    let assembled = '';
    let source: 'llm' | 'custom_response' = 'llm';

    try {
      await api.streamChat(
        {
          conversationId: conversationId ?? undefined,
          message: text,
          useRag: true,
          useMemory: true,
        },
        (chunk) => {
          if (chunk.type === 'custom_response') source = 'custom_response';
          if (chunk.type === 'token' && typeof chunk.content === 'string') {
            assembled += chunk.content;
            updateLastAssistant(assembled, source);
          }
          if (chunk.type === 'done' && chunk.metadata && typeof chunk.metadata === 'object') {
            const meta = chunk.metadata as { conversationId?: string };
            if (meta.conversationId && meta.conversationId !== conversationId) {
              setConversationId(meta.conversationId);
            }
          }
        },
      );
      await loadConversations();
    } catch (error) {
      updateLastAssistant(error instanceof Error ? `Error: ${error.message}` : 'Error');
    } finally {
      setStreaming(false);
    }
  }

  async function renameActive() {
    if (!conversationId) return;
    const title = window.prompt('Conversation title');
    if (!title) return;
    await api.request(`/api/chat/conversations/${conversationId}`, {
      method: 'PATCH',
      body: JSON.stringify({ title }),
    });
    await loadConversations();
  }

  async function archiveActive() {
    if (!conversationId) return;
    await api.request(`/api/chat/conversations/${conversationId}/archive`, { method: 'POST' });
    resetActive();
    await loadConversations();
  }

  async function deleteActive() {
    if (!conversationId) return;
    await api.request(`/api/chat/conversations/${conversationId}`, { method: 'DELETE' });
    resetActive();
    await loadConversations();
  }

  async function exportActive() {
    if (!conversationId) return;
    const data = await api.request<unknown>(`/api/chat/conversations/${conversationId}/export`);
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `dimai-conversation-${conversationId}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function runSearch() {
    if (!search.trim()) {
      await loadConversations();
      return;
    }
    const data = await api.request<{ items: Array<{ id: string; title: string; updated_at: string }> }>(
      `/api/chat/conversations/search?q=${encodeURIComponent(search)}`,
    );
    setConversations(data.items);
  }

  return (
    <div className="grid min-h-screen grid-cols-1 lg:grid-cols-[300px_1fr]">
      <aside className="border-r border-[var(--line)] bg-black/20 p-4 backdrop-blur">
        <div className="mb-6">
          <div className="font-[var(--font-display)] text-3xl font-extrabold tracking-tight">DimAI</div>
          <p className="mt-1 text-sm text-[var(--muted)]">Local-first assistant</p>
        </div>

        <button
          className="mb-4 w-full rounded-xl bg-[var(--accent)] px-3 py-2 font-medium text-black transition hover:brightness-110"
          onClick={() => resetActive()}
        >
          New chat
        </button>

        <div className="mb-3 flex gap-2">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search…"
            className="w-full rounded-xl border border-[var(--line)] bg-[var(--bg-2)] px-3 py-2 text-sm outline-none focus:border-[var(--accent)]"
          />
          <button
            onClick={() => void runSearch()}
            className="rounded-xl border border-[var(--line)] px-3 text-sm hover:border-[var(--accent)]"
          >
            Go
          </button>
        </div>

        <div className="space-y-1 overflow-y-auto max-h-[60vh]">
          {conversations.map((c) => (
            <button
              key={c.id}
              onClick={() => void openConversation(c.id)}
              className={`block w-full rounded-xl px-3 py-2 text-left text-sm transition ${
                c.id === conversationId ? 'bg-[var(--bg-2)] text-white' : 'text-[var(--muted)] hover:bg-white/5'
              }`}
            >
              <div className="truncate">{c.title}</div>
            </button>
          ))}
        </div>

        <div className="mt-6 space-y-2 border-t border-[var(--line)] pt-4 text-sm text-[var(--muted)]">
          <div>{email}</div>
          <div className="uppercase tracking-wider text-xs">{role}</div>
          {(role === 'admin' || role === 'moderator') && (
            <a href="/admin" className="block text-[var(--accent)] hover:underline">
              Admin panel
            </a>
          )}
          <button
            className="text-[var(--danger)]"
            onClick={() => {
              clear();
              router.replace('/login');
            }}
          >
            Sign out
          </button>
        </div>
      </aside>

      <main className="flex min-h-screen flex-col">
        <header className="flex items-center justify-between border-b border-[var(--line)] px-6 py-4">
          <div>
            <h1 className="font-[var(--font-display)] text-xl font-bold">Conversation</h1>
            <p className="text-sm text-[var(--muted)]">
              {conversationId ? conversationId.slice(0, 8) : 'Draft'}
            </p>
          </div>
          <div className="flex flex-wrap gap-2 text-sm">
            <button onClick={() => void renameActive()} className="rounded-lg border border-[var(--line)] px-3 py-1.5">
              Rename
            </button>
            <button onClick={() => void archiveActive()} className="rounded-lg border border-[var(--line)] px-3 py-1.5">
              Archive
            </button>
            <button onClick={() => void exportActive()} className="rounded-lg border border-[var(--line)] px-3 py-1.5">
              Export
            </button>
            <button onClick={() => void deleteActive()} className="rounded-lg border border-[var(--danger)] px-3 py-1.5 text-[var(--danger)]">
              Delete
            </button>
          </div>
        </header>

        <section className="flex-1 space-y-4 overflow-y-auto px-6 py-6">
          {messages.length === 0 ? (
            <div className="mx-auto mt-24 max-w-xl text-center">
              <h2 className="font-[var(--font-display)] text-4xl font-extrabold">DimAI</h2>
              <p className="mt-3 text-[var(--muted)]">
                Ask anything. Custom triggers resolve instantly. Everything else streams from your local model.
              </p>
            </div>
          ) : (
            messages.map((m) => <MessageBubble key={m.id} message={m} />)
          )}
          <div ref={bottomRef} />
        </section>

        <footer className="border-t border-[var(--line)] p-4">
          <div className="mx-auto flex max-w-3xl gap-2">
            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void sendMessage();
                }
              }}
              rows={2}
              placeholder="Message DimAI…"
              className="w-full resize-none rounded-2xl border border-[var(--line)] bg-[var(--bg-2)] px-4 py-3 outline-none focus:border-[var(--accent)]"
            />
            <button
              disabled={streaming || !input.trim()}
              onClick={() => void sendMessage()}
              className="rounded-2xl bg-[var(--accent)] px-5 font-semibold text-black disabled:opacity-40"
            >
              Send
            </button>
          </div>
        </footer>
      </main>
    </div>
  );
}
