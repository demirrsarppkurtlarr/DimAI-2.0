import type { LlmProviderId, MessageRole, StreamChunk, TokenUsage } from '@dimai/shared';

export interface ChatMessageInput {
  role: MessageRole;
  content: string;
  name?: string;
  toolCallId?: string;
}

export interface CompletionOptions {
  model: string;
  temperature?: number;
  topP?: number;
  topK?: number;
  maxTokens?: number;
  stop?: string[];
  tools?: ToolDefinition[];
  signal?: AbortSignal;
}

export interface CompletionResult {
  content: string;
  model: string;
  finishReason: 'stop' | 'length' | 'tool_calls' | 'error';
  toolCalls?: ToolCall[];
  usage: TokenUsage;
  raw?: unknown;
}

export interface ToolDefinition {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

export interface ToolCall {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
}

export interface EmbeddingResult {
  embedding: number[];
  model: string;
  dimensions: number;
}

export interface ILLMProvider {
  readonly id: LlmProviderId;
  health(): Promise<boolean>;
  listModels(): Promise<string[]>;
  complete(messages: ChatMessageInput[], options: CompletionOptions): Promise<CompletionResult>;
  stream(
    messages: ChatMessageInput[],
    options: CompletionOptions,
  ): AsyncIterable<StreamChunk>;
}

export interface IEmbeddingProvider {
  readonly id: string;
  embed(text: string, model?: string): Promise<EmbeddingResult>;
  embedBatch(texts: string[], model?: string): Promise<EmbeddingResult[]>;
}

export interface IModelLoader {
  resolveModelId(logicalModelId: string, provider: LlmProviderId): string;
  getContextWindow(logicalModelId: string): number;
  getLicenseNotice(logicalModelId: string): string;
  listCatalog(): ModelCatalogEntry[];
  health(provider: LlmProviderId): Promise<boolean>;
}

export interface ModelCatalogEntry {
  id: string;
  displayName: string;
  family: string;
  providerModelIds: Partial<Record<LlmProviderId, string>>;
  contextWindow: number;
  licenseNotice: string;
}

export interface IPromptBuilder {
  buildSystemPrompt(vars?: Record<string, string>): string;
  buildRagPrompt(retrievedContext: string): string;
  buildMemoryPrompt(userProfile: string, longTermMemories: string): string;
  buildSummaryPrompt(conversation: string): string;
  buildPlanningPrompt(): string;
}

export interface AssembledContext {
  system: string;
  messages: ChatMessageInput[];
  retrievedChunkIds: string[];
  memoryIds: string[];
  estimatedTokens: number;
}

export interface IContextBuilder {
  build(input: {
    userMessage: string;
    history: ChatMessageInput[];
    userProfile?: string;
    longTermMemories?: string;
    retrievedContext?: string;
    maxContextTokens: number;
  }): AssembledContext;
}

export interface CustomResponseMatch {
  matched: true;
  ruleId: string;
  response: string;
  strategy: 'exact' | 'alias' | 'regex' | 'fuzzy';
  score: number;
}

export interface CustomResponseMiss {
  matched: false;
}

export type CustomResponseResult = CustomResponseMatch | CustomResponseMiss;

export interface ICustomResponseEngine {
  match(input: string): CustomResponseResult;
  reload(): Promise<void>;
  listRules(): CustomResponseRuleView[];
}

export interface CustomResponseRuleView {
  id: string;
  enabled: boolean;
  priority: number;
  matchType: 'exact' | 'alias' | 'regex' | 'fuzzy';
  patterns: string[];
  response: string;
}

export interface ISafetyManager {
  inspectInput(text: string): SafetyVerdict;
  inspectOutput(text: string): SafetyVerdict;
}

export interface SafetyVerdict {
  allowed: boolean;
  reasons: string[];
  redactedText?: string;
}

export interface IStreamingEngine {
  fromText(text: string, meta?: Record<string, unknown>): AsyncIterable<StreamChunk>;
  fromProvider(
    providerStream: AsyncIterable<StreamChunk>,
  ): AsyncIterable<StreamChunk>;
  customResponse(
    response: string,
    ruleId: string,
    strategy: string,
    score: number,
  ): AsyncIterable<StreamChunk>;
}

export interface IAnalyticsManager {
  track(event: string, properties?: Record<string, unknown>): void;
  flush(): Promise<void>;
}

export interface IConfigurationManager {
  get<T = unknown>(key: string): T;
  getString(key: string, fallback?: string): string;
  getNumber(key: string, fallback?: number): number;
  getBoolean(key: string, fallback?: boolean): boolean;
  reload(): Promise<void>;
}
