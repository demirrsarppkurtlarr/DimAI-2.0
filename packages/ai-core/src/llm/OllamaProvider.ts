import type { LlmProviderId, StreamChunk } from '@dimai/shared';
import type {
  ChatMessageInput,
  CompletionOptions,
  CompletionResult,
  EmbeddingResult,
  IEmbeddingProvider,
  ILLMProvider,
  ToolCall,
} from '../interfaces/llm.js';

export interface OllamaProviderOptions {
  baseUrl: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

interface OllamaChatResponse {
  model: string;
  message?: { role: string; content: string; tool_calls?: Array<{
    function?: { name?: string; arguments?: unknown };
    id?: string;
  }> };
  done_reason?: string;
  prompt_eval_count?: number;
  eval_count?: number;
}

export class OllamaProvider implements ILLMProvider, IEmbeddingProvider {
  readonly id: LlmProviderId = 'ollama';
  private readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof fetch;

  constructor(options: OllamaProviderOptions) {
    this.baseUrl = options.baseUrl.replace(/\/$/, '');
    this.timeoutMs = options.timeoutMs ?? 120_000;
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  async health(): Promise<boolean> {
    try {
      const res = await this.fetchImpl(`${this.baseUrl}/api/tags`, {
        signal: AbortSignal.timeout(5_000),
      });
      return res.ok;
    } catch {
      return false;
    }
  }

  async listModels(): Promise<string[]> {
    const res = await this.request('/api/tags', { method: 'GET' });
    const body = (await res.json()) as { models?: Array<{ name: string }> };
    return (body.models ?? []).map((m) => m.name);
  }

  async complete(messages: ChatMessageInput[], options: CompletionOptions): Promise<CompletionResult> {
    const res = await this.request('/api/chat', {
      method: 'POST',
      body: JSON.stringify({
        model: options.model,
        messages: toOllamaMessages(messages),
        stream: false,
        options: {
          temperature: options.temperature,
          top_p: options.topP,
          top_k: options.topK,
          num_predict: options.maxTokens,
          stop: options.stop,
        },
        tools: options.tools?.map((tool) => ({
          type: 'function',
          function: {
            name: tool.name,
            description: tool.description,
            parameters: tool.parameters,
          },
        })),
      }),
      signal: options.signal,
    });

    const body = (await res.json()) as OllamaChatResponse;
    const toolCalls = parseToolCalls(body);
    return {
      content: body.message?.content ?? '',
      model: body.model ?? options.model,
      finishReason: toolCalls.length ? 'tool_calls' : 'stop',
      toolCalls: toolCalls.length ? toolCalls : undefined,
      usage: {
        promptTokens: body.prompt_eval_count ?? 0,
        completionTokens: body.eval_count ?? 0,
        totalTokens: (body.prompt_eval_count ?? 0) + (body.eval_count ?? 0),
      },
      raw: body,
    };
  }

  async *stream(
    messages: ChatMessageInput[],
    options: CompletionOptions,
  ): AsyncIterable<StreamChunk> {
    const res = await this.request('/api/chat', {
      method: 'POST',
      body: JSON.stringify({
        model: options.model,
        messages: toOllamaMessages(messages),
        stream: true,
        options: {
          temperature: options.temperature,
          top_p: options.topP,
          top_k: options.topK,
          num_predict: options.maxTokens,
          stop: options.stop,
        },
      }),
      signal: options.signal,
    });

    if (!res.body) {
      yield { type: 'error', errorCode: 'NO_STREAM_BODY', content: 'Ollama returned no stream body' };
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
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        try {
          const parsed = JSON.parse(trimmed) as OllamaChatResponse & { done?: boolean };
          const token = parsed.message?.content ?? '';
          if (token) {
            yield { type: 'token', content: token };
          }
          if (parsed.done) {
            yield {
              type: 'done',
              metadata: {
                model: parsed.model,
                promptTokens: parsed.prompt_eval_count ?? 0,
                completionTokens: parsed.eval_count ?? 0,
              },
            };
          }
        } catch {
          // ignore malformed partial lines
        }
      }
    }
  }

  async embed(text: string, model = 'nomic-embed-text'): Promise<EmbeddingResult> {
    const res = await this.request('/api/embeddings', {
      method: 'POST',
      body: JSON.stringify({ model, prompt: text }),
    });
    const body = (await res.json()) as { embedding: number[] };
    return {
      embedding: body.embedding,
      model,
      dimensions: body.embedding.length,
    };
  }

  async embedBatch(texts: string[], model = 'nomic-embed-text'): Promise<EmbeddingResult[]> {
    const results: EmbeddingResult[] = [];
    for (const text of texts) {
      results.push(await this.embed(text, model));
    }
    return results;
  }

  private async request(path: string, init: RequestInit): Promise<Response> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs);
    const signal = init.signal
      ? anySignal([init.signal, controller.signal])
      : controller.signal;

    try {
      const res = await this.fetchImpl(`${this.baseUrl}${path}`, {
        ...init,
        headers: {
          'content-type': 'application/json',
          ...(init.headers ?? {}),
        },
        signal,
      });
      if (!res.ok) {
        const text = await res.text();
        throw new Error(`Ollama error ${res.status}: ${text}`);
      }
      return res;
    } finally {
      clearTimeout(timeout);
    }
  }
}

function toOllamaMessages(messages: ChatMessageInput[]): Array<{ role: string; content: string }> {
  return messages.map((m) => ({ role: m.role, content: m.content }));
}

function parseToolCalls(body: OllamaChatResponse): ToolCall[] {
  const calls = body.message?.tool_calls ?? [];
  return calls
    .map((call, index) => {
      const name = call.function?.name;
      if (!name) return null;
      let args: Record<string, unknown> = {};
      const rawArgs = call.function?.arguments;
      if (typeof rawArgs === 'string') {
        try {
          args = JSON.parse(rawArgs) as Record<string, unknown>;
        } catch {
          args = { raw: rawArgs };
        }
      } else if (rawArgs && typeof rawArgs === 'object') {
        args = rawArgs as Record<string, unknown>;
      }
      return {
        id: call.id ?? `tool_${index}`,
        name,
        arguments: args,
      } satisfies ToolCall;
    })
    .filter((x): x is ToolCall => x !== null);
}

function anySignal(signals: AbortSignal[]): AbortSignal {
  const controller = new AbortController();
  for (const signal of signals) {
    if (signal.aborted) {
      controller.abort(signal.reason);
      return controller.signal;
    }
    signal.addEventListener('abort', () => controller.abort(signal.reason), { once: true });
  }
  return controller.signal;
}
