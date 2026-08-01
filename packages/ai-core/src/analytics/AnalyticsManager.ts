import type { IAnalyticsManager } from '../interfaces/llm.js';

export class AnalyticsManager implements IAnalyticsManager {
  private readonly queue: Array<{ event: string; properties: Record<string, unknown>; at: string }> = [];

  constructor(private readonly enabled: boolean) {}

  track(event: string, properties: Record<string, unknown> = {}): void {
    if (!this.enabled) return;
    this.queue.push({ event, properties, at: new Date().toISOString() });
    if (this.queue.length > 1000) this.queue.shift();
  }

  async flush(): Promise<void> {
    // Production sink (DB / log shipper) is wired in Infrastructure; core keeps an in-memory buffer.
    this.queue.length = 0;
  }

  snapshot(): Array<{ event: string; properties: Record<string, unknown>; at: string }> {
    return [...this.queue];
  }
}
