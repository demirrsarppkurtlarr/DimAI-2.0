import { randomUUID } from 'node:crypto';
import type { ChatMessage, MemoryRecord, MemoryType } from '@dimai/shared';
import type { IMemoryManager } from '../interfaces/memory.js';
import type { ILLMManager, IPromptBuilder } from '../interfaces/index.js';

export interface MemoryStorePort {
  listMessages(conversationId: string, limit: number): Promise<ChatMessage[]>;
  appendMessage(message: ChatMessage): Promise<void>;
  saveMemory(memory: MemoryRecord): Promise<MemoryRecord>;
  updateMemory(memory: MemoryRecord): Promise<MemoryRecord>;
  listMemories(userId: string, type?: MemoryType): Promise<MemoryRecord[]>;
  searchMemories(userId: string, query: string, limit: number): Promise<MemoryRecord[]>;
}

export class InMemoryMemoryStore implements MemoryStorePort {
  private readonly messages = new Map<string, ChatMessage[]>();
  private readonly memories = new Map<string, MemoryRecord>();

  async listMessages(conversationId: string, limit: number): Promise<ChatMessage[]> {
    const all = this.messages.get(conversationId) ?? [];
    return all.slice(-limit);
  }

  async appendMessage(message: ChatMessage): Promise<void> {
    const list = this.messages.get(message.conversationId) ?? [];
    list.push(message);
    this.messages.set(message.conversationId, list);
  }

  async saveMemory(memory: MemoryRecord): Promise<MemoryRecord> {
    this.memories.set(memory.id, memory);
    return memory;
  }

  async updateMemory(memory: MemoryRecord): Promise<MemoryRecord> {
    this.memories.set(memory.id, memory);
    return memory;
  }

  async listMemories(userId: string, type?: MemoryType): Promise<MemoryRecord[]> {
    return [...this.memories.values()].filter(
      (m) => m.userId === userId && (type ? m.type === type : true),
    );
  }

  async searchMemories(userId: string, query: string, limit: number): Promise<MemoryRecord[]> {
    const q = query.toLowerCase();
    return (await this.listMemories(userId))
      .filter((m) => m.content.toLowerCase().includes(q))
      .slice(0, limit);
  }
}

export class MemoryManager implements IMemoryManager {
  constructor(
    private readonly store: MemoryStorePort,
    private readonly options: {
      shortTermMaxMessages: number;
      compressionThreshold: number;
    },
    private readonly llm?: ILLMManager,
    private readonly prompts?: IPromptBuilder,
  ) {}

  getShortTerm(conversationId: string, limit?: number): Promise<ChatMessage[]> {
    return this.store.listMessages(conversationId, limit ?? this.options.shortTermMaxMessages);
  }

  appendShortTerm(conversationId: string, message: ChatMessage): Promise<void> {
    return this.store.appendMessage({ ...message, conversationId });
  }

  async compressIfNeeded(conversationId: string, userId: string): Promise<MemoryRecord | null> {
    const messages = await this.getShortTerm(conversationId, this.options.shortTermMaxMessages + 10);
    if (messages.length < this.options.compressionThreshold) return null;
    return this.summarizeConversation(conversationId, userId);
  }

  async saveLongTerm(userId: string, content: string, importance = 0.5): Promise<MemoryRecord> {
    const now = new Date().toISOString();
    return this.store.saveMemory({
      id: randomUUID(),
      userId,
      type: 'long_term',
      content,
      importance,
      metadata: {},
      createdAt: now,
      updatedAt: now,
      expiresAt: null,
    });
  }

  searchLongTerm(userId: string, query: string, limit = 8): Promise<MemoryRecord[]> {
    return this.store.searchMemories(userId, query, limit);
  }

  getProfileMemory(userId: string): Promise<MemoryRecord[]> {
    return this.store.listMemories(userId, 'profile');
  }

  async upsertPreference(userId: string, key: string, value: string): Promise<MemoryRecord> {
    const existing = (await this.store.listMemories(userId, 'preference')).find(
      (m) => m.metadata.key === key,
    );
    const now = new Date().toISOString();
    if (existing) {
      return this.store.updateMemory({
        ...existing,
        content: value,
        updatedAt: now,
        metadata: { ...existing.metadata, key },
      });
    }
    return this.store.saveMemory({
      id: randomUUID(),
      userId,
      type: 'preference',
      content: value,
      importance: 0.7,
      metadata: { key },
      createdAt: now,
      updatedAt: now,
      expiresAt: null,
    });
  }

  async upsertKnowledge(
    userId: string,
    content: string,
    metadata: Record<string, unknown> = {},
  ): Promise<MemoryRecord> {
    const now = new Date().toISOString();
    return this.store.saveMemory({
      id: randomUUID(),
      userId,
      type: 'knowledge',
      content,
      importance: 0.6,
      metadata,
      createdAt: now,
      updatedAt: now,
      expiresAt: null,
    });
  }

  async summarizeConversation(conversationId: string, userId: string): Promise<MemoryRecord> {
    const messages = await this.getShortTerm(conversationId, 200);
    const transcript = messages.map((m) => `${m.role}: ${m.content}`).join('\n');
    let summary = transcript.slice(0, 2000);

    if (this.llm && this.prompts) {
      const prompt = this.prompts.buildSummaryPrompt(transcript);
      const result = await this.llm.complete(
        [
          { role: 'system', content: 'You compress conversations into durable memories.' },
          { role: 'user', content: prompt },
        ],
        { model: '', maxTokens: 600, temperature: 0.2 },
      );
      summary = result.content;
    }

    const now = new Date().toISOString();
    return this.store.saveMemory({
      id: randomUUID(),
      userId,
      type: 'summary',
      content: summary,
      importance: 0.8,
      metadata: { conversationId },
      createdAt: now,
      updatedAt: now,
      expiresAt: null,
    });
  }

  listByType(userId: string, type: MemoryType): Promise<MemoryRecord[]> {
    return this.store.listMemories(userId, type);
  }
}
