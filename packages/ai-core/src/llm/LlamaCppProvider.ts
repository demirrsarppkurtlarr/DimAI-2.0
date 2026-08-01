import type { LlmProviderId, StreamChunk } from '@dimai/shared';
import type {
  ChatMessageInput,
  CompletionOptions,
  CompletionResult,
  ILLMProvider,
} from '../interfaces/llm.js';

export interface LlamaCppProviderOptions {
  baseUrl: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

/**
 * llama.cpp OpenAI-compatible server adapter.
 * Application code depends only on ILLMProvider — never on llama.cpp types.
 */
export class LlamaCppProvider implements ILLMProvider {
  readonly id: LlmProviderId = 'llamacpp';
  private readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof fetch;

  constructor(options: LlamaCppProviderOptions) {
    this.baseUrl = options.baseUrl.replace(/\/$/, '');
    this.timeoutMs = options.timeoutMs ?? 120_000;
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  async health(): Promise<boolean> {
    try {
      const res = await this.fetchImpl(`${this.baseUrl}/health`, {
        signal: AbortSignal.timeout(5_000),
      });
      return res.ok;
    } catch {
      try {
        const res = await this.fetchImpl(`${this.baseUrl}/v1/models`, {
          signal: AbortSignal.timeout(5_000),
        });
        return res.ok;
      } catch {
        return false;
      }
    }
  }

  async listModels(): Promise<string[]> {
    const res = await this.request('/v1/models', { method: 'GET' });
    const body = (await res.json()) as { data?: Array<{ id: string }> };
    return (body.data ?? []).map((m) => m.id);
  }

  async complete(messages: ChatMessageInput[], options: CompletionOptions): Promise<CompletionResult> {
    const res = await this.request('/v1/chat/completions', {
      method: 'POST',
      body: JSON.stringify({
        model: options.model,
        messages,
        temperature: options.temperature,
        top_p: options.topP,
        max_tokens: options.maxTokens,
        stop: options.stop,
        stream: false,
      }),
      signal: options.signal,
    });

    const body = (await res.json()) as {
      model?: string;
      choices?: Array<{ message?: { content?: string }; finish_reason?: string }>;
      usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
    };

    const content = body.choices?.[0]?.message?.content ?? '';
    return {
      content,
      model: body.model ?? options.model,
      finishReason: body.choices?.[0]?.finish_reason === 'length' ? 'length' : 'stop',
      usage: {
        promptTokens: body.usage?.prompt_tokens ?? 0,
        completionTokens: body.usage?.completion_tokens ?? 0,
        totalTokens: body.usage?.total_tokens ?? 0,
      },
      raw: body,
    };
  }

  async *stream(
    messages: ChatMessageInput[],
    options: CompletionOptions,
  ): AsyncIterable<StreamChunk> {
    const res = await this.request('/v1/chat/completions', {
      method: 'POST',
      body: JSON.stringify({
        model: options.model,
        messages,
        temperature: options.temperature,
        top_p: options.topP,
        max_tokens: options.maxTokens,
        stop: options.stop,
        stream: true,
      }),
      signal: options.signal,
    });

    if (!res.body) {
      yield { type: 'error', errorCode: 'NO_STREAM_BODY', content: 'llama.cpp returned no stream body' };
      yield { type: 'done' };
      return;
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const parts = buffer.split('\n');
      buffer = parts.pop() ?? '';
      for (const part of parts) {
        const line = part.trim();
        if (!line.startsWith('data:')) continue;
        const payload = line.slice(5).trim();
        if (payload === '[DONE]') {
          yield { type: 'done' };
          continue;
        }
        try {
          const parsed = JSON.parse(payload) as {
            choices?: Array<{ delta?: { content?: string } }>;
          };
          const token = parsed.choices?.[0]?.delta?.content;
          if (token) yield { type: 'token', content: token };
        } catch {
          // ignore partial JSON
        }
      }
    }
  }

  private async request(path: string, init: RequestInit): Promise<Response> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const res = await this.fetchImpl(`${this.baseUrl}${path}`, {
        ...init,
        headers: {
          'content-type': 'application/json',
          ...(init.headers ?? {}),
        },
        signal: init.signal ?? controller.signal,
      });
      if (!res.ok) {
        const text = await res.text();
        throw new Error(`llama.cpp error ${res.status}: ${text}`);
      }
      return res;
    } finally {
      clearTimeout(timeout);
    }
  }
}
