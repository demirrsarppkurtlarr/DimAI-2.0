import type { StreamChunk } from '@dimai/shared';
import type {
  AssembledContext,
  ICustomResponseEngine,
  ISafetyManager,
  IStreamingEngine,
} from '../interfaces/llm.js';
import type { IAnalyticsManager } from '../interfaces/llm.js';
import type { IResponseGenerator } from '../interfaces/agents.js';
import type { IMemoryManager } from '../interfaces/memory.js';
import type { IRagPipeline } from '../interfaces/rag.js';

export interface ChatOrchestratorInput {
  userId: string;
  conversationId: string;
  message: string;
  model: string;
  temperature?: number;
  maxTokens?: number;
  useRag?: boolean;
  useMemory?: boolean;
  roles?: string[];
}

/**
 * Central chat pipeline:
 * Safety → Custom Response (short-circuit) → Memory/RAG → LLM stream
 */
export class ChatOrchestrator {
  constructor(
    private readonly customResponses: ICustomResponseEngine,
    private readonly safety: ISafetyManager,
    private readonly memory: IMemoryManager,
    private readonly rag: IRagPipeline,
    private readonly contextBuilder: {
      build: (input: {
        userMessage: string;
        history: Array<{ role: 'system' | 'user' | 'assistant' | 'tool'; content: string }>;
        userProfile?: string;
        longTermMemories?: string;
        retrievedContext?: string;
        maxContextTokens: number;
      }) => AssembledContext;
    },
    private readonly responseGenerator: IResponseGenerator,
    private readonly streaming: IStreamingEngine,
    private readonly analytics: IAnalyticsManager,
    _llm: unknown,
    private readonly options: {
      contextWindow: number;
      ragMaxContextTokens: number;
    },
  ) {}

  async *run(input: ChatOrchestratorInput): AsyncIterable<StreamChunk> {
    const safetyIn = this.safety.inspectInput(input.message);
    if (!safetyIn.allowed) {
      yield {
        type: 'error',
        errorCode: 'SAFETY_BLOCKED',
        content: safetyIn.reasons.join('; '),
      };
      yield { type: 'done' };
      this.analytics.track('chat.safety_blocked', { userId: input.userId, reasons: safetyIn.reasons });
      return;
    }

    const custom = this.customResponses.match(input.message);
    if (custom.matched) {
      this.analytics.track('chat.custom_response', {
        userId: input.userId,
        ruleId: custom.ruleId,
        strategy: custom.strategy,
        score: custom.score,
      });
      yield* this.streaming.customResponse(
        custom.response,
        custom.ruleId,
        custom.strategy,
        custom.score,
      );
      return;
    }

    const history = await this.memory.getShortTerm(input.conversationId);
    const historyMessages = history.map((m) => ({
      role: m.role as 'system' | 'user' | 'assistant' | 'tool',
      content: m.content,
    }));

    let userProfile = '';
    let longTerm = '';
    if (input.useMemory !== false) {
      const profile = await this.memory.getProfileMemory(input.userId);
      userProfile = profile.map((p) => p.content).join('\n');
      const memories = await this.memory.searchLongTerm(input.userId, input.message, 6);
      longTerm = memories.map((m) => m.content).join('\n');
    }

    let retrievedContext = '';
    if (input.useRag !== false) {
      const hits = await this.rag.retrieve(input.userId, input.message);
      retrievedContext = this.rag.buildContext(hits, this.options.ragMaxContextTokens);
    }

    const assembled = this.contextBuilder.build({
      userMessage: input.message,
      history: historyMessages,
      userProfile,
      longTermMemories: longTerm,
      retrievedContext: retrievedContext || undefined,
      maxContextTokens: this.options.contextWindow,
    });

    this.analytics.track('chat.llm_start', {
      userId: input.userId,
      conversationId: input.conversationId,
      model: input.model,
      estimatedTokens: assembled.estimatedTokens,
    });

    const stream = this.responseGenerator.generate({
      assembledMessages: assembled.messages,
      model: input.model,
      temperature: input.temperature,
      maxTokens: input.maxTokens,
      stream: true,
    });

    let full = '';
    for await (const chunk of stream as AsyncIterable<StreamChunk>) {
      if (chunk.type === 'token' && chunk.content) full += chunk.content;
      if (chunk.type === 'error') {
        yield chunk;
        yield { type: 'done' };
        return;
      }
      yield chunk;
    }

    const safetyOut = this.safety.inspectOutput(full);
    if (safetyOut.redactedText && safetyOut.redactedText !== full) {
      yield {
        type: 'token',
        content: `\n\n[safety] ${safetyOut.reasons.join('; ')}`,
      };
    }

    this.analytics.track('chat.llm_complete', {
      userId: input.userId,
      conversationId: input.conversationId,
      chars: full.length,
    });

    // Ensure provider always closed with done if it forgot
    // (StreamingEngine / providers normally emit done themselves)
  }
}
