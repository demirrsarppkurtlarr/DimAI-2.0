import type { StreamChunk } from '@dimai/shared';
import type { IStreamingEngine } from '../interfaces/llm.js';

export class StreamingEngine implements IStreamingEngine {
  async *fromText(text: string, meta: Record<string, unknown> = {}): AsyncIterable<StreamChunk> {
    const chunkSize = 24;
    for (let i = 0; i < text.length; i += chunkSize) {
      yield { type: 'token', content: text.slice(i, i + chunkSize), metadata: meta };
    }
    yield { type: 'done', metadata: meta };
  }

  async *fromProvider(providerStream: AsyncIterable<StreamChunk>): AsyncIterable<StreamChunk> {
    for await (const chunk of providerStream) {
      yield chunk;
    }
  }

  async *customResponse(
    response: string,
    ruleId: string,
    strategy: string,
    score: number,
  ): AsyncIterable<StreamChunk> {
    yield {
      type: 'custom_response',
      content: response,
      metadata: { ruleId, strategy, score },
    };
    yield* this.fromText(response, { ruleId, strategy, score, source: 'custom_response' });
  }
}
