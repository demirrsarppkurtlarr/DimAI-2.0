'use client';

import { create } from 'zustand';

export interface UiMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  source?: 'llm' | 'custom_response';
}

interface ChatState {
  conversationId: string | null;
  conversations: Array<{ id: string; title: string; updated_at: string }>;
  messages: UiMessage[];
  streaming: boolean;
  setConversations: (items: Array<{ id: string; title: string; updated_at: string }>) => void;
  setConversationId: (id: string | null) => void;
  setMessages: (messages: UiMessage[]) => void;
  appendMessage: (message: UiMessage) => void;
  updateLastAssistant: (content: string, source?: 'llm' | 'custom_response') => void;
  setStreaming: (value: boolean) => void;
  resetActive: () => void;
}

export const useChatStore = create<ChatState>((set, get) => ({
  conversationId: null,
  conversations: [],
  messages: [],
  streaming: false,
  setConversations: (items) => set({ conversations: items }),
  setConversationId: (id) => set({ conversationId: id }),
  setMessages: (messages) => set({ messages }),
  appendMessage: (message) => set({ messages: [...get().messages, message] }),
  updateLastAssistant: (content, source) => {
    const messages = [...get().messages];
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      if (messages[i]?.role === 'assistant') {
        messages[i] = { ...messages[i]!, content, source: source ?? messages[i]!.source };
        break;
      }
    }
    set({ messages });
  },
  setStreaming: (value) => set({ streaming: value }),
  resetActive: () => set({ conversationId: null, messages: [] }),
}));
