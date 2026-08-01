export const APP_NAME = 'DimAI' as const;
export const APP_VERSION = '2.0.0' as const;

export const ROLES = ['admin', 'moderator', 'user'] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_HIERARCHY: Record<Role, number> = {
  admin: 100,
  moderator: 50,
  user: 10,
};

export const CONVERSATION_STATUSES = ['active', 'archived', 'deleted'] as const;
export type ConversationStatus = (typeof CONVERSATION_STATUSES)[number];

export const MESSAGE_ROLES = ['system', 'user', 'assistant', 'tool'] as const;
export type MessageRole = (typeof MESSAGE_ROLES)[number];

export const LLM_PROVIDERS = ['ollama', 'llamacpp'] as const;
export type LlmProviderId = (typeof LLM_PROVIDERS)[number];

export const MEMORY_TYPES = [
  'short_term',
  'long_term',
  'profile',
  'preference',
  'knowledge',
  'summary',
] as const;
export type MemoryType = (typeof MEMORY_TYPES)[number];

export const TOOL_NAMES = [
  'calculator',
  'filesystem',
  'weather',
  'web_search',
  'code_execution',
  'image_generation',
  'database_query',
  'custom_plugin',
] as const;
export type ToolName = (typeof TOOL_NAMES)[number];
