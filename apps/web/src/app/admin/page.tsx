'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ApiClient } from '@/lib/api';
import { useAuthStore } from '@/stores/auth';

interface RuleView {
  id: string;
  enabled: boolean;
  priority: number;
  matchType: string;
  patterns: string[];
  response: string;
}

export default function AdminPage() {
  const router = useRouter();
  const { accessToken, role } = useAuthStore();
  const api = useMemo(() => new ApiClient(() => useAuthStore.getState().accessToken), []);
  const [rules, setRules] = useState<RuleView[]>([]);
  const [models, setModels] = useState<unknown>(null);
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (!accessToken) {
      router.replace('/login');
      return;
    }
    if (role !== 'admin' && role !== 'moderator') {
      router.replace('/');
      return;
    }
    void load();
  }, [accessToken, role]);

  async function load() {
    const [rulesRes, modelsRes] = await Promise.all([
      api.request<{ items: RuleView[] }>('/api/admin/custom-responses'),
      api.request('/api/admin/models'),
    ]);
    setRules(rulesRes.items);
    setModels(modelsRes);
  }

  async function reloadRules() {
    await api.request('/api/admin/custom-responses/reload', { method: 'POST' });
    setMessage('Custom responses reloaded from JSON config');
    await load();
  }

  return (
    <div className="mx-auto min-h-screen max-w-5xl px-6 py-10">
      <div className="mb-8 flex items-end justify-between gap-4">
        <div>
          <a href="/" className="text-sm text-[var(--muted)] hover:text-[var(--accent)]">
            ← Back to chat
          </a>
          <h1 className="mt-2 font-[var(--font-display)] text-4xl font-extrabold">Admin</h1>
          <p className="text-[var(--muted)]">Custom responses, models, and ops controls</p>
        </div>
        {role === 'admin' ? (
          <button
            onClick={() => void reloadRules()}
            className="rounded-xl bg-[var(--accent)] px-4 py-2 font-semibold text-black"
          >
            Reload JSON rules
          </button>
        ) : null}
      </div>

      {message ? <p className="mb-4 text-sm text-[var(--accent)]">{message}</p> : null}

      <section className="mb-10 rounded-3xl border border-[var(--line)] bg-black/20 p-6">
        <h2 className="text-xl font-semibold">Custom response rules</h2>
        <p className="mt-1 text-sm text-[var(--muted)]">
          Editable via <code>config/custom-responses/responses.json</code>. Matches short-circuit before the LLM.
        </p>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-[var(--muted)]">
              <tr>
                <th className="py-2">ID</th>
                <th>Type</th>
                <th>Patterns</th>
                <th>Response</th>
                <th>Priority</th>
              </tr>
            </thead>
            <tbody>
              {rules.map((rule) => (
                <tr key={rule.id} className="border-t border-[var(--line)] align-top">
                  <td className="py-3 font-mono text-xs">{rule.id}</td>
                  <td>{rule.matchType}</td>
                  <td className="max-w-xs break-words text-[var(--muted)]">{rule.patterns.join(', ')}</td>
                  <td className="max-w-sm break-words">{rule.response}</td>
                  <td>{rule.priority}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="rounded-3xl border border-[var(--line)] bg-black/20 p-6">
        <h2 className="text-xl font-semibold">Model catalog</h2>
        <pre className="mt-4 overflow-x-auto rounded-2xl bg-black/40 p-4 text-xs text-[var(--muted)]">
          {JSON.stringify(models, null, 2)}
        </pre>
      </section>
    </div>
  );
}
