export type {
  Role,
  ConversationStatus,
  MessageRole,
  LlmProviderId,
  MemoryType,
  ToolName,
} from '../constants/index.js';

export interface UserProfile {
  id: string;
  email: string;
  displayName: string | null;
  avatarUrl: string | null;
  role: import('../constants/index.js').Role;
  preferences: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface Conversation {
  id: string;
  userId: string;
  title: string;
  status: import('../constants/index.js').ConversationStatus;
  modelId: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
  archivedAt: string | null;
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  role: import('../constants/index.js').MessageRole;
  content: string;
  tokenCount: number | null;
  toolName: string | null;
  toolCallId: string | null;
  attachments: MessageAttachment[];
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface MessageAttachment {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  storagePath: string;
  kind: 'image' | 'file' | 'document';
}

export interface MemoryRecord {
  id: string;
  userId: string;
  type: import('../constants/index.js').MemoryType;
  content: string;
  importance: number;
  embedding?: number[];
  metadata: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
  expiresAt: string | null;
}

export interface DocumentRecord {
  id: string;
  userId: string;
  title: string;
  source: string;
  mimeType: string;
  storagePath: string;
  status: 'pending' | 'processing' | 'ready' | 'failed';
  chunkCount: number;
  metadata: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface DocumentChunk {
  id: string;
  documentId: string;
  userId: string;
  chunkIndex: number;
  content: string;
  tokenCount: number;
  embedding?: number[];
  metadata: Record<string, unknown>;
}

export interface StreamChunk {
  type: 'token' | 'tool_call' | 'tool_result' | 'error' | 'done' | 'custom_response';
  content?: string;
  toolName?: string;
  toolCallId?: string;
  errorCode?: string;
  metadata?: Record<string, unknown>;
}

export interface ChatCompletionRequest {
  conversationId?: string;
  message: string;
  modelId?: string;
  temperature?: number;
  maxTokens?: number;
  useRag?: boolean;
  useMemory?: boolean;
  useTools?: boolean;
  attachmentIds?: string[];
}

export interface ChatCompletionResult {
  conversationId: string;
  messageId: string;
  content: string;
  source: 'llm' | 'custom_response';
  customRuleId?: string;
  modelId?: string;
  usage?: TokenUsage;
}

export interface TokenUsage {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
}

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
}
