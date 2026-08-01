import { readFile } from 'node:fs/promises';
import type { IPromptBuilder } from '../interfaces/llm.js';

interface PromptFile {
  version: number;
  system: { id: string; template: string };
  rag: { id: string; template: string };
  memory: { id: string; template: string };
  summarize: { id: string; template: string };
  planning: { id: string; template: string };
}

export class PromptBuilder implements IPromptBuilder {
  private prompts: PromptFile | null = null;

  constructor(private readonly promptsPath: string) {}

  async load(): Promise<void> {
    const raw = await readFile(this.promptsPath, 'utf8');
    this.prompts = JSON.parse(raw) as PromptFile;
  }

  buildSystemPrompt(vars: Record<string, string> = {}): string {
    return this.apply(this.require().system.template, vars);
  }

  buildRagPrompt(retrievedContext: string): string {
    return this.apply(this.require().rag.template, { retrieved_context: retrievedContext });
  }

  buildMemoryPrompt(userProfile: string, longTermMemories: string): string {
    return this.apply(this.require().memory.template, {
      user_profile: userProfile,
      long_term_memories: longTermMemories,
    });
  }

  buildSummaryPrompt(conversation: string): string {
    return this.apply(this.require().summarize.template, { conversation });
  }

  buildPlanningPrompt(): string {
    return this.require().planning.template;
  }

  private apply(template: string, vars: Record<string, string>): string {
    return template.replace(/\{\{(\w+)\}\}/g, (_match, key: string) => vars[key] ?? '');
  }

  private require(): PromptFile {
    if (!this.prompts) throw new Error('Prompts not loaded. Call PromptBuilder.load() first.');
    return this.prompts;
  }
}
