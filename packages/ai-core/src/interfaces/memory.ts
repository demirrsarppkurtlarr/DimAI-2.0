import type { ChatMessage, MemoryRecord, MemoryType } from '@dimai/shared';

export interface IMemoryManager {
  getShortTerm(conversationId: string, limit?: number): Promise<ChatMessage[]>;
  appendShortTerm(conversationId: string, message: ChatMessage): Promise<void>;
  compressIfNeeded(conversationId: string, userId: string): Promise<MemoryRecord | null>;
  saveLongTerm(userId: string, content: string, importance?: number): Promise<MemoryRecord>;
  searchLongTerm(userId: string, query: string, limit?: number): Promise<MemoryRecord[]>;
  getProfileMemory(userId: string): Promise<MemoryRecord[]>;
  upsertPreference(userId: string, key: string, value: string): Promise<MemoryRecord>;
  upsertKnowledge(userId: string, content: string, metadata?: Record<string, unknown>): Promise<MemoryRecord>;
  summarizeConversation(conversationId: string, userId: string): Promise<MemoryRecord>;
  listByType(userId: string, type: MemoryType): Promise<MemoryRecord[]>;
}

export interface IConversationManager {
  create(userId: string, title?: string, modelId?: string): Promise<{ id: string; title: string }>;
  rename(conversationId: string, userId: string, title: string): Promise<void>;
  archive(conversationId: string, userId: string): Promise<void>;
  softDelete(conversationId: string, userId: string): Promise<void>;
  search(userId: string, query: string, page: number, pageSize: number): Promise<{
    items: Array<{ id: string; title: string; updatedAt: string }>;
    total: number;
  }>;
  exportConversation(conversationId: string, userId: string): Promise<unknown>;
  importConversation(userId: string, payload: unknown): Promise<{ id: string }>;
}

export interface ISessionManager {
  getOrCreate(sessionKey: string, userId: string): Promise<SessionState>;
  touch(sessionKey: string): Promise<void>;
  clear(sessionKey: string): Promise<void>;
}

export interface SessionState {
  sessionKey: string;
  userId: string;
  conversationId: string | null;
  createdAt: string;
  lastActiveAt: string;
  metadata: Record<string, unknown>;
}
