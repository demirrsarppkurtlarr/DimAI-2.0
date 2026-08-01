export interface ToolContext {
  userId: string;
  conversationId: string;
  roles: string[];
  signal?: AbortSignal;
}

export interface ToolResult {
  ok: boolean;
  output: string;
  data?: unknown;
  error?: string;
}

export interface ITool {
  readonly name: string;
  readonly description: string;
  readonly parametersSchema: Record<string, unknown>;
  execute(args: Record<string, unknown>, ctx: ToolContext): Promise<ToolResult>;
}

export interface IToolRegistry {
  register(tool: ITool): void;
  get(name: string): ITool | undefined;
  list(): ITool[];
  execute(name: string, args: Record<string, unknown>, ctx: ToolContext): Promise<ToolResult>;
}

export interface IPluginManager {
  loadFromDirectory(dir: string): Promise<number>;
  registerTool(tool: ITool): void;
  listPlugins(): string[];
}

export interface AgentPlanStep {
  id: string;
  description: string;
  toolName?: string;
  toolArgs?: Record<string, unknown>;
}

export interface AgentPlan {
  steps: AgentPlanStep[];
  rationale: string;
}

export interface IPlanningPipeline {
  plan(userMessage: string, availableTools: ITool[]): Promise<AgentPlan>;
}

export interface IReasoningPipeline {
  reason(input: {
    userMessage: string;
    contextMessages: Array<{ role: string; content: string }>;
    plan?: AgentPlan;
  }): Promise<{ thoughts: string; shouldCallTools: boolean }>;
}

export interface IAgentManager {
  run(input: {
    userId: string;
    conversationId: string;
    userMessage: string;
    roles: string[];
  }): Promise<{ finalAnswer: string; steps: AgentPlanStep[] }>;
}

export interface IResponseGenerator {
  generate(input: {
    assembledMessages: Array<{ role: string; content: string }>;
    model: string;
    temperature?: number;
    maxTokens?: number;
    stream?: boolean;
  }): Promise<string> | AsyncIterable<import('@dimai/shared').StreamChunk>;
}

export interface ILLMManager {
  getProvider(): import('./llm.js').ILLMProvider;
  getEmbeddingProvider(): import('./llm.js').IEmbeddingProvider;
  complete(
    messages: import('./llm.js').ChatMessageInput[],
    options: import('./llm.js').CompletionOptions,
  ): Promise<import('./llm.js').CompletionResult>;
  stream(
    messages: import('./llm.js').ChatMessageInput[],
    options: import('./llm.js').CompletionOptions,
  ): AsyncIterable<import('@dimai/shared').StreamChunk>;
}
