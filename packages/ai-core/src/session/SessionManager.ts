import { randomUUID } from 'node:crypto';
import type { ISessionManager, SessionState } from '../interfaces/memory.js';

export class SessionManager implements ISessionManager {
  private readonly sessions = new Map<string, SessionState>();

  async getOrCreate(sessionKey: string, userId: string): Promise<SessionState> {
    const existing = this.sessions.get(sessionKey);
    if (existing && existing.userId === userId) {
      existing.lastActiveAt = new Date().toISOString();
      return existing;
    }
    const now = new Date().toISOString();
    const state: SessionState = {
      sessionKey: sessionKey || randomUUID(),
      userId,
      conversationId: null,
      createdAt: now,
      lastActiveAt: now,
      metadata: {},
    };
    this.sessions.set(state.sessionKey, state);
    return state;
  }

  async touch(sessionKey: string): Promise<void> {
    const session = this.sessions.get(sessionKey);
    if (session) session.lastActiveAt = new Date().toISOString();
  }

  async clear(sessionKey: string): Promise<void> {
    this.sessions.delete(sessionKey);
  }
}
