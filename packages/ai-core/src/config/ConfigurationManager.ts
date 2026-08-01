import type { IConfigurationManager } from '../interfaces/llm.js';

export class ConfigurationManager implements IConfigurationManager {
  private readonly store = new Map<string, unknown>();

  constructor(initial: Record<string, unknown> = {}) {
    for (const [key, value] of Object.entries(initial)) {
      this.store.set(key, value);
    }
  }

  static fromEnv(env: NodeJS.ProcessEnv = process.env): ConfigurationManager {
    return new ConfigurationManager({
      NODE_ENV: env.NODE_ENV ?? 'development',
      APP_NAME: env.APP_NAME ?? 'DimAI',
      APP_VERSION: env.APP_VERSION ?? '2.0.0',
      API_PORT: Number(env.API_PORT ?? env.PORT ?? 4000),
      API_HOST: env.API_HOST ?? '0.0.0.0',
      LOG_LEVEL: env.LOG_LEVEL ?? 'info',
      CORS_ORIGINS: (env.CORS_ORIGINS ?? 'http://localhost:3000').split(',').map((s) => s.trim()),
      SUPABASE_URL: env.SUPABASE_URL ?? '',
      SUPABASE_ANON_KEY: env.SUPABASE_ANON_KEY ?? '',
      SUPABASE_SERVICE_ROLE_KEY: env.SUPABASE_SERVICE_ROLE_KEY ?? '',
      DATABASE_URL: env.DATABASE_URL ?? '',
      LLM_PROVIDER: env.LLM_PROVIDER ?? 'ollama',
      LLM_BASE_URL: env.LLM_BASE_URL ?? 'http://127.0.0.1:11434',
      LLM_MODEL: env.LLM_MODEL ?? 'qwen3:8b',
      LLM_TIMEOUT_MS: Number(env.LLM_TIMEOUT_MS ?? 120000),
      LLM_TEMPERATURE: Number(env.LLM_TEMPERATURE ?? 0.7),
      LLM_TOP_P: Number(env.LLM_TOP_P ?? 0.9),
      LLM_TOP_K: Number(env.LLM_TOP_K ?? 40),
      LLM_MAX_TOKENS: Number(env.LLM_MAX_TOKENS ?? 4096),
      LLM_CONTEXT_WINDOW: Number(env.LLM_CONTEXT_WINDOW ?? 32768),
      LLAMACPP_BASE_URL: env.LLAMACPP_BASE_URL ?? 'http://127.0.0.1:8080',
      EMBEDDING_PROVIDER: env.EMBEDDING_PROVIDER ?? 'ollama',
      EMBEDDING_BASE_URL: env.EMBEDDING_BASE_URL ?? 'http://127.0.0.1:11434',
      EMBEDDING_MODEL: env.EMBEDDING_MODEL ?? 'nomic-embed-text',
      EMBEDDING_DIMENSIONS: Number(env.EMBEDDING_DIMENSIONS ?? 768),
      CUSTOM_RESPONSES_PATH: env.CUSTOM_RESPONSES_PATH ?? './config/custom-responses/responses.json',
      CUSTOM_RESPONSES_ENABLED: (env.CUSTOM_RESPONSES_ENABLED ?? 'true') === 'true',
      CUSTOM_RESPONSES_FUZZY_THRESHOLD: Number(env.CUSTOM_RESPONSES_FUZZY_THRESHOLD ?? 0.86),
      CUSTOM_RESPONSES_RELOAD_MS: Number(env.CUSTOM_RESPONSES_RELOAD_MS ?? 5000),
      MEMORY_SHORT_TERM_MAX_MESSAGES: Number(env.MEMORY_SHORT_TERM_MAX_MESSAGES ?? 40),
      MEMORY_COMPRESSION_THRESHOLD: Number(env.MEMORY_COMPRESSION_THRESHOLD ?? 30),
      RAG_ENABLED: (env.RAG_ENABLED ?? 'true') === 'true',
      RAG_CHUNK_SIZE: Number(env.RAG_CHUNK_SIZE ?? 800),
      RAG_CHUNK_OVERLAP: Number(env.RAG_CHUNK_OVERLAP ?? 120),
      RAG_TOP_K: Number(env.RAG_TOP_K ?? 6),
      RAG_MIN_SCORE: Number(env.RAG_MIN_SCORE ?? 0.72),
      RAG_MAX_CONTEXT_TOKENS: Number(env.RAG_MAX_CONTEXT_TOKENS ?? 6000),
      SAFETY_ENABLED: (env.SAFETY_ENABLED ?? 'true') === 'true',
      SAFETY_MAX_INPUT_CHARS: Number(env.SAFETY_MAX_INPUT_CHARS ?? 32000),
      SAFETY_BLOCK_PII_LEAK: (env.SAFETY_BLOCK_PII_LEAK ?? 'true') === 'true',
      RATE_LIMIT_WINDOW_MS: Number(env.RATE_LIMIT_WINDOW_MS ?? 60000),
      RATE_LIMIT_MAX_REQUESTS: Number(env.RATE_LIMIT_MAX_REQUESTS ?? 120),
      RATE_LIMIT_CHAT_MAX: Number(env.RATE_LIMIT_CHAT_MAX ?? 30),
      UPLOAD_MAX_BYTES: Number(env.UPLOAD_MAX_BYTES ?? 20971520),
      ANALYTICS_ENABLED: (env.ANALYTICS_ENABLED ?? 'true') === 'true',
      MODEL_CATALOG_PATH: env.MODEL_CATALOG_PATH ?? './config/models/catalog.json',
      PROMPTS_PATH: env.PROMPTS_PATH ?? './config/prompts/default.json',
    });
  }

  get<T = unknown>(key: string): T {
    return this.store.get(key) as T;
  }

  getString(key: string, fallback = ''): string {
    const value = this.store.get(key);
    return typeof value === 'string' ? value : fallback;
  }

  getNumber(key: string, fallback = 0): number {
    const value = this.store.get(key);
    return typeof value === 'number' && !Number.isNaN(value) ? value : fallback;
  }

  getBoolean(key: string, fallback = false): boolean {
    const value = this.store.get(key);
    return typeof value === 'boolean' ? value : fallback;
  }

  set(key: string, value: unknown): void {
    this.store.set(key, value);
  }

  async reload(): Promise<void> {
    const fresh = ConfigurationManager.fromEnv(process.env);
    this.store.clear();
    for (const [key, value] of fresh.store.entries()) {
      this.store.set(key, value);
    }
  }
}
