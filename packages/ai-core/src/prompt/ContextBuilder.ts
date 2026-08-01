import type { AssembledContext, ChatMessageInput, IContextBuilder, IPromptBuilder } from '../interfaces/llm.js';

function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

export class ContextBuilder implements IContextBuilder {
  constructor(private readonly promptBuilder: IPromptBuilder) {}

  build(input: {
    userMessage: string;
    history: ChatMessageInput[];
    userProfile?: string;
    longTermMemories?: string;
    retrievedContext?: string;
    maxContextTokens: number;
  }): AssembledContext {
    const systemParts: string[] = [this.promptBuilder.buildSystemPrompt()];

    if (input.userProfile || input.longTermMemories) {
      systemParts.push(
        this.promptBuilder.buildMemoryPrompt(input.userProfile ?? '', input.longTermMemories ?? ''),
      );
    }

    if (input.retrievedContext) {
      systemParts.push(this.promptBuilder.buildRagPrompt(input.retrievedContext));
    }

    const system = systemParts.filter(Boolean).join('\n\n');
    const messages: ChatMessageInput[] = [{ role: 'system', content: system }];

    let used = estimateTokens(system) + estimateTokens(input.userMessage);
    const historyReversed = [...input.history].reverse();
    const kept: ChatMessageInput[] = [];

    for (const msg of historyReversed) {
      const cost = estimateTokens(msg.content) + 4;
      if (used + cost > input.maxContextTokens) break;
      kept.push(msg);
      used += cost;
    }

    kept.reverse();
    messages.push(...kept);
    messages.push({ role: 'user', content: input.userMessage });

    return {
      system,
      messages,
      retrievedChunkIds: [],
      memoryIds: [],
      estimatedTokens: used,
    };
  }
}
