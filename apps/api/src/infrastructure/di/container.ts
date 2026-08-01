import path from 'node:path';
import { config as loadEnv } from 'dotenv';
import {
  AnalyticsManager,
  CalculatorTool,
  ChatOrchestrator,
  CodeExecutionTool,
  ConfigurationManager,
  ContextBuilder,
  createLLMProvider,
  CustomResponseEngine,
  DocumentIngestor,
  FilesystemTool,
  ImageGenerationTool,
  InMemoryMemoryStore,
  InMemoryVectorStore,
  LLMManager,
  MemoryManager,
  ModelLoader,
  OllamaProvider,
  PlanningPipeline,
  PluginManager,
  PromptBuilder,
  RagPipeline,
  ReasoningPipeline,
  RecursiveChunker,
  ResponseGenerator,
  SafetyManager,
  SessionManager,
  StreamingEngine,
  ToolRegistry,
  WeatherTool,
  WebSearchTool,
  AgentManager,
} from '@dimai/ai-core';
import type { LlmProviderId } from '@dimai/shared';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { createLogger } from '../logging/logger.js';

loadEnv({ path: path.resolve(process.cwd(), '../../.env') });
loadEnv();

export interface AppContainer {
  config: ConfigurationManager;
  logger: ReturnType<typeof createLogger>;
  supabase: SupabaseClient;
  supabaseAdmin: SupabaseClient;
  customResponses: CustomResponseEngine;
  chatOrchestrator: ChatOrchestrator;
  memoryManager: MemoryManager;
  ragPipeline: RagPipeline;
  toolRegistry: ToolRegistry;
  sessionManager: SessionManager;
  analytics: AnalyticsManager;
  llmManager: LLMManager;
  agentManager: AgentManager;
  modelLoader: ModelLoader;
}

export async function createContainer(): Promise<AppContainer> {
  const config = ConfigurationManager.fromEnv(process.env);
  const logger = createLogger(config.getString('LOG_LEVEL', 'info'));

  const supabaseUrl = config.getString('SUPABASE_URL');
  const anonKey = config.getString('SUPABASE_ANON_KEY');
  const serviceKey = config.getString('SUPABASE_SERVICE_ROLE_KEY');

  const supabase = createClient(supabaseUrl || 'http://127.0.0.1:54321', anonKey || 'dev-anon-key', {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const supabaseAdmin = createClient(
    supabaseUrl || 'http://127.0.0.1:54321',
    serviceKey || anonKey || 'dev-service-key',
    { auth: { persistSession: false, autoRefreshToken: false } },
  );

  const providerId = (config.getString('LLM_PROVIDER', 'ollama') as LlmProviderId) || 'ollama';
  const provider = createLLMProvider(providerId, {
    baseUrl:
      providerId === 'llamacpp'
        ? config.getString('LLAMACPP_BASE_URL', 'http://127.0.0.1:8080')
        : config.getString('LLM_BASE_URL', 'http://127.0.0.1:11434'),
    timeoutMs: config.getNumber('LLM_TIMEOUT_MS', 120000),
  });

  const embeddingProvider =
    providerId === 'ollama'
      ? (provider as OllamaProvider)
      : new OllamaProvider({
          baseUrl: config.getString('EMBEDDING_BASE_URL', 'http://127.0.0.1:11434'),
          timeoutMs: config.getNumber('LLM_TIMEOUT_MS', 120000),
        });

  const modelLoader = new ModelLoader(
    path.resolve(process.cwd(), config.getString('MODEL_CATALOG_PATH', '../../config/models/catalog.json')),
    new Map([[provider.id, provider]]),
  );
  await modelLoader.load();

  const llmManager = new LLMManager(
    provider,
    embeddingProvider,
    modelLoader,
    config.getString('LLM_MODEL', 'qwen3:8b'),
  );

  const promptBuilder = new PromptBuilder(
    path.resolve(process.cwd(), config.getString('PROMPTS_PATH', '../../config/prompts/default.json')),
  );
  await promptBuilder.load();

  const customResponses = new CustomResponseEngine({
    filePath: path.resolve(
      process.cwd(),
      config.getString('CUSTOM_RESPONSES_PATH', '../../config/custom-responses/responses.json'),
    ),
    enabled: config.getBoolean('CUSTOM_RESPONSES_ENABLED', true),
    fuzzyThreshold: config.getNumber('CUSTOM_RESPONSES_FUZZY_THRESHOLD', 0.86),
    reloadIntervalMs: config.getNumber('CUSTOM_RESPONSES_RELOAD_MS', 5000),
  });
  await customResponses.start();

  const safety = new SafetyManager({
    enabled: config.getBoolean('SAFETY_ENABLED', true),
    maxInputChars: config.getNumber('SAFETY_MAX_INPUT_CHARS', 32000),
    blockPiiLeak: config.getBoolean('SAFETY_BLOCK_PII_LEAK', true),
  });

  const memoryStore = new InMemoryMemoryStore();
  const memoryManager = new MemoryManager(
    memoryStore,
    {
      shortTermMaxMessages: config.getNumber('MEMORY_SHORT_TERM_MAX_MESSAGES', 40),
      compressionThreshold: config.getNumber('MEMORY_COMPRESSION_THRESHOLD', 30),
    },
    llmManager,
    promptBuilder,
  );

  const chunker = new RecursiveChunker();
  const vectorStore = new InMemoryVectorStore({
    dimensions: config.getNumber('EMBEDDING_DIMENSIONS', 768),
  });
  const ingestor = new DocumentIngestor(chunker, embeddingProvider, vectorStore, {
    chunkSize: config.getNumber('RAG_CHUNK_SIZE', 800),
    overlap: config.getNumber('RAG_CHUNK_OVERLAP', 120),
    embeddingModel: config.getString('EMBEDDING_MODEL', 'nomic-embed-text'),
  });
  const ragPipeline = new RagPipeline(ingestor, embeddingProvider, vectorStore, {
    topK: config.getNumber('RAG_TOP_K', 6),
    minScore: config.getNumber('RAG_MIN_SCORE', 0.72),
    embeddingModel: config.getString('EMBEDDING_MODEL', 'nomic-embed-text'),
    maxContextTokens: config.getNumber('RAG_MAX_CONTEXT_TOKENS', 6000),
  });

  const toolRegistry = new ToolRegistry();
  toolRegistry.register(new CalculatorTool());
  toolRegistry.register(new WeatherTool());
  toolRegistry.register(new WebSearchTool());
  toolRegistry.register(new CodeExecutionTool());
  toolRegistry.register(new ImageGenerationTool());
  toolRegistry.register(
    new FilesystemTool(path.resolve(process.cwd(), '../../storage/local')),
  );

  const pluginManager = new PluginManager(toolRegistry);
  await pluginManager.loadFromDirectory(path.resolve(process.cwd(), '../../plugins'));

  const streaming = new StreamingEngine();
  const analytics = new AnalyticsManager(config.getBoolean('ANALYTICS_ENABLED', true));
  const contextBuilder = new ContextBuilder(promptBuilder);
  const responseGenerator = new ResponseGenerator(llmManager);
  const sessionManager = new SessionManager();

  const chatOrchestrator = new ChatOrchestrator(
    customResponses,
    safety,
    memoryManager,
    ragPipeline,
    contextBuilder,
    responseGenerator,
    streaming,
    analytics,
    llmManager,
    {
      contextWindow: config.getNumber('LLM_CONTEXT_WINDOW', 32768),
      ragMaxContextTokens: config.getNumber('RAG_MAX_CONTEXT_TOKENS', 6000),
    },
  );

  const planning = new PlanningPipeline(llmManager);
  const reasoning = new ReasoningPipeline(llmManager);
  const agentManager = new AgentManager(
    planning,
    reasoning,
    toolRegistry,
    responseGenerator,
    config.getString('LLM_MODEL', 'qwen3:8b'),
  );

  logger.info('DimAI container ready', {
    provider: provider.id,
    model: config.getString('LLM_MODEL', 'qwen3:8b'),
    customResponses: customResponses.listRules().length,
    tools: toolRegistry.list().map((t) => t.name),
  });

  return {
    config,
    logger,
    supabase,
    supabaseAdmin,
    customResponses,
    chatOrchestrator,
    memoryManager,
    ragPipeline,
    toolRegistry,
    sessionManager,
    analytics,
    llmManager,
    agentManager,
    modelLoader,
  };
}
