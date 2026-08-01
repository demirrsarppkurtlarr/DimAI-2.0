'use client';

import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeHighlight from 'rehype-highlight';
import type { UiMessage } from '@/stores/chat';

export function MessageBubble({ message }: { message: UiMessage }) {
  const isUser = message.role === 'user';
  return (
    <article
      className={`max-w-3xl rounded-2xl px-4 py-3 leading-relaxed ${
        isUser
          ? 'ml-auto bg-[color-mix(in_oklab,var(--accent)_18%,transparent)] border border-[color-mix(in_oklab,var(--accent)_35%,transparent)]'
          : 'mr-auto bg-[var(--bg-2)] border border-[var(--line)]'
      }`}
    >
      <div className="mb-1 flex items-center gap-2 text-xs uppercase tracking-[0.14em] text-[var(--muted)]">
        <span>{isUser ? 'You' : 'DimAI'}</span>
        {message.source === 'custom_response' ? (
          <span className="rounded-full border border-[var(--accent-2)] px-2 py-0.5 text-[10px] text-[var(--accent-2)]">
            custom
          </span>
        ) : null}
      </div>
      <div className="prose prose-invert max-w-none text-[15px] [&_pre]:overflow-x-auto [&_pre]:rounded-xl [&_pre]:bg-black/40 [&_pre]:p-3 [&_code]:font-[var(--font-mono)]">
        <ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={[rehypeHighlight]}>
          {message.content || (isUser ? '' : '…')}
        </ReactMarkdown>
      </div>
    </article>
  );
}
