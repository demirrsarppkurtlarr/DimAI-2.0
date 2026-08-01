import type { StreamChunk } from '@dimai/shared';
import type {
  AgentPlan,
  AgentPlanStep,
  IAgentManager,
  IPlanningPipeline,
  IReasoningPipeline,
  IResponseGenerator,
  ITool,
  IToolRegistry,
} from '../interfaces/agents.js';
import type { ILLMManager } from '../interfaces/agents.js';
import type { ChatMessageInput } from '../interfaces/llm.js';

export class PlanningPipeline implements IPlanningPipeline {
  constructor(private readonly llm: ILLMManager) {}

  async plan(userMessage: string, availableTools: ITool[]): Promise<AgentPlan> {
    const toolList = availableTools.map((t) => `- ${t.name}: ${t.description}`).join('\n');
    const result = await this.llm.complete(
      [
        {
          role: 'system',
          content:
            'Create a short JSON plan: {"rationale":"...","steps":[{"id":"1","description":"...","toolName":"optional"}]}',
        },
        {
          role: 'user',
          content: `User request:\n${userMessage}\n\nAvailable tools:\n${toolList || '(none)'}`,
        },
      ],
      { model: '', temperature: 0.2, maxTokens: 500 },
    );

    try {
      const jsonStart = result.content.indexOf('{');
      const jsonEnd = result.content.lastIndexOf('}');
      if (jsonStart >= 0 && jsonEnd > jsonStart) {
        const parsed = JSON.parse(result.content.slice(jsonStart, jsonEnd + 1)) as AgentPlan;
        if (Array.isArray(parsed.steps)) return parsed;
      }
    } catch {
      // fall through
    }

    return {
      rationale: 'Direct answer without tools',
      steps: [{ id: '1', description: 'Answer the user directly' }],
    };
  }
}

export class ReasoningPipeline implements IReasoningPipeline {
  constructor(private readonly llm: ILLMManager) {}

  async reason(input: {
    userMessage: string;
    contextMessages: Array<{ role: string; content: string }>;
    plan?: AgentPlan;
  }): Promise<{ thoughts: string; shouldCallTools: boolean }> {
    const result = await this.llm.complete(
      [
        {
          role: 'system',
          content:
            'Reason briefly. Reply JSON: {"thoughts":"...","shouldCallTools":false}',
        },
        ...input.contextMessages.map((m) => ({
          role: m.role as ChatMessageInput['role'],
          content: m.content,
        })),
        {
          role: 'user',
          content: `Plan: ${JSON.stringify(input.plan ?? null)}\nRequest: ${input.userMessage}`,
        },
      ],
      { model: '', temperature: 0.2, maxTokens: 300 },
    );

    try {
      const jsonStart = result.content.indexOf('{');
      const jsonEnd = result.content.lastIndexOf('}');
      if (jsonStart >= 0 && jsonEnd > jsonStart) {
        const parsed = JSON.parse(result.content.slice(jsonStart, jsonEnd + 1)) as {
          thoughts?: string;
          shouldCallTools?: boolean;
        };
        return {
          thoughts: parsed.thoughts ?? result.content,
          shouldCallTools: Boolean(parsed.shouldCallTools),
        };
      }
    } catch {
      // fall through
    }
    return { thoughts: result.content, shouldCallTools: false };
  }
}

export class ResponseGenerator implements IResponseGenerator {
  constructor(private readonly llm: ILLMManager) {}

  generate(input: {
    assembledMessages: Array<{ role: string; content: string }>;
    model: string;
    temperature?: number;
    maxTokens?: number;
    stream?: boolean;
  }): Promise<string> | AsyncIterable<StreamChunk> {
    const messages = input.assembledMessages.map((m) => ({
      role: m.role as ChatMessageInput['role'],
      content: m.content,
    }));
    const options = {
      model: input.model,
      temperature: input.temperature,
      maxTokens: input.maxTokens,
    };

    if (input.stream) {
      return this.llm.stream(messages, options);
    }

    return this.llm.complete(messages, options).then((r) => r.content);
  }
}

export class AgentManager implements IAgentManager {
  constructor(
    private readonly planning: IPlanningPipeline,
    private readonly reasoning: IReasoningPipeline,
    private readonly tools: IToolRegistry,
    private readonly responseGenerator: IResponseGenerator,
    private readonly defaultModel: string,
  ) {}

  async run(input: {
    userId: string;
    conversationId: string;
    userMessage: string;
    roles: string[];
  }): Promise<{ finalAnswer: string; steps: AgentPlanStep[] }> {
    const available = this.tools.list();
    const plan = await this.planning.plan(input.userMessage, available);
    const reasoned = await this.reasoning.reason({
      userMessage: input.userMessage,
      contextMessages: [],
      plan,
    });

    const observations: string[] = [];
    if (reasoned.shouldCallTools) {
      for (const step of plan.steps) {
        if (!step.toolName) continue;
        const result = await this.tools.execute(step.toolName, step.toolArgs ?? {}, {
          userId: input.userId,
          conversationId: input.conversationId,
          roles: input.roles,
        });
        observations.push(
          `Tool ${step.toolName}: ${result.ok ? result.output : result.error ?? 'failed'}`,
        );
      }
    }

    const assembled = [
      { role: 'system', content: 'You are DimAI. Use tool observations if present.' },
      ...(observations.length
        ? [{ role: 'system', content: `Observations:\n${observations.join('\n')}` }]
        : []),
      { role: 'user', content: input.userMessage },
    ];

    const generated = await this.responseGenerator.generate({
      assembledMessages: assembled,
      model: this.defaultModel,
      stream: false,
    });

    const finalAnswer =
      typeof generated === 'string' ? generated : await collectText(generated as AsyncIterable<StreamChunk>);
    return { finalAnswer, steps: plan.steps };
  }
}

async function collectText(stream: AsyncIterable<StreamChunk>): Promise<string> {
  let out = '';
  for await (const chunk of stream) {
    if (chunk.type === 'token' && chunk.content) out += chunk.content;
  }
  return out;
}
