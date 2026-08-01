import { z } from 'zod';
import { CONVERSATION_STATUSES, LLM_PROVIDERS, MESSAGE_ROLES, ROLES } from '../constants/index.js';

export const roleSchema = z.enum(ROLES);
export const conversationStatusSchema = z.enum(CONVERSATION_STATUSES);
export const messageRoleSchema = z.enum(MESSAGE_ROLES);
export const llmProviderSchema = z.enum(LLM_PROVIDERS);

export const registerSchema = z.object({
  email: z.string().email().max(320),
  password: z.string().min(8).max(128),
  displayName: z.string().min(1).max(120).optional(),
});

export const loginSchema = z.object({
  email: z.string().email().max(320),
  password: z.string().min(1).max(128),
});

export const chatRequestSchema = z.object({
  conversationId: z.string().uuid().optional(),
  message: z.string().min(1).max(32000),
  modelId: z.string().min(1).max(120).optional(),
  temperature: z.number().min(0).max(2).optional(),
  maxTokens: z.number().int().min(1).max(128000).optional(),
  useRag: z.boolean().optional().default(true),
  useMemory: z.boolean().optional().default(true),
  useTools: z.boolean().optional().default(true),
  attachmentIds: z.array(z.string().uuid()).max(10).optional(),
});

export const renameConversationSchema = z.object({
  title: z.string().min(1).max(200),
});

export const searchConversationsSchema = z.object({
  q: z.string().min(1).max(200),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export const createDocumentSchema = z.object({
  title: z.string().min(1).max(300),
  source: z.string().min(1).max(500).optional(),
});

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type ChatRequestInput = z.infer<typeof chatRequestSchema>;
