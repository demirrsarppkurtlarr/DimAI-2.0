import type { LlmProviderId, StreamChunk } from '@dimai/shared';
import type {
  ChatMessageInput,
  CompletionOptions,
  CompletionResult,
  IEmbeddingProvider,
  ILLMManager,
  ILLMProvider,
  IModelLoader,
} from '../interfaces/index.js';
import { OllamaProvider } from './OllamaProvider.js';
import { LlamaCppProvider } from './LlamaCppProvider.js';

export class LLMManager implements ILLMManager {
  constructor(
    private readonly provider: ILLMProvider,
    private readonly embeddingProvider: IEmbeddingProvider,
    private readonly modelLoader: IModelLoader,
    private readonly defaultLogicalModel: string,
  ) {}

  getProvider(): ILLMProvider {
    return this.provider;
  }

  getEmbeddingProvider(): IEmbeddingProvider {
    return this.embeddingProvider;
  }

  getModelLoader(): IModelLoader {
    return this.modelLoader;
  }

  async complete(messages: ChatMessageInput[], options: CompletionOptions): Promise<CompletionResult> {
    const resolved: CompletionOptions = {
      ...options,
      model: this.modelLoader.resolveModelId(options.model || this.defaultLogicalModel, this.provider.id),
    };
    return this.provider.complete(messages, resolved);
  }

  stream(messages: ChatMessageInput[], options: CompletionOptions): AsyncIterable<StreamChunk> {
    const resolved: CompletionOptions = {
      ...options,
      model: this.modelLoader.resolveModelId(options.model || this.defaultLogicalModel, this.provider.id),
    };
    return this.provider.stream(messages, resolved);
  }
}

export function createLLMProvider(
  providerId: LlmProviderId,
  options: { baseUrl: string; timeoutMs?: number },
): ILLMProvider {
  if (providerId === 'llamacpp') {
    return new LlamaCppProvider(options);
  }
  return new OllamaProvider(options);
}
