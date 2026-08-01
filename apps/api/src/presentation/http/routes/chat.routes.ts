import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import { chatRequestSchema, renameConversationSchema, searchConversationsSchema } from '@dimai/shared';
import { getAuthed, requireAuth } from '../middleware/auth.js';

export function createChatRouter(): Router {
  const router = Router();
  router.use(requireAuth());

  router.get('/conversations', async (req, res, next) => {
    try {
      const { user, container } = getAuthed(req);
      const { data, error } = await container.supabaseAdmin
        .from('conversations')
        .select('*')
        .eq('user_id', user!.id)
        .neq('status', 'deleted')
        .order('updated_at', { ascending: false })
        .limit(100);
      if (error) throw error;
      res.json({ items: data ?? [] });
    } catch (error) {
      next(error);
    }
  });

  router.get('/conversations/search', async (req, res, next) => {
    try {
      const { user, container } = getAuthed(req);
      const query = searchConversationsSchema.parse(req.query);
      const { data, error } = await container.supabaseAdmin.rpc('search_conversations', {
        p_user_id: user!.id,
        p_query: query.q,
        p_limit: query.pageSize,
        p_offset: (query.page - 1) * query.pageSize,
      });
      if (error) throw error;
      res.json({ items: data ?? [], page: query.page, pageSize: query.pageSize });
    } catch (error) {
      next(error);
    }
  });

  router.post('/conversations', async (req, res, next) => {
    try {
      const { user, container } = getAuthed(req);
      const title = String(req.body?.title ?? 'New conversation').slice(0, 200);
      const { data, error } = await container.supabaseAdmin
        .from('conversations')
        .insert({
          user_id: user!.id,
          title,
          model_id: container.config.getString('LLM_MODEL', 'qwen3:8b'),
        })
        .select('*')
        .single();
      if (error) throw error;
      res.status(201).json(data);
    } catch (error) {
      next(error);
    }
  });

  router.patch('/conversations/:id', async (req, res, next) => {
    try {
      const { user, container } = getAuthed(req);
      const body = renameConversationSchema.parse(req.body);
      const { data, error } = await container.supabaseAdmin
        .from('conversations')
        .update({ title: body.title })
        .eq('id', req.params.id)
        .eq('user_id', user!.id)
        .select('*')
        .single();
      if (error) throw error;
      res.json(data);
    } catch (error) {
      next(error);
    }
  });

  router.post('/conversations/:id/archive', async (req, res, next) => {
    try {
      const { user, container } = getAuthed(req);
      const { data, error } = await container.supabaseAdmin
        .from('conversations')
        .update({ status: 'archived', archived_at: new Date().toISOString() })
        .eq('id', req.params.id)
        .eq('user_id', user!.id)
        .select('*')
        .single();
      if (error) throw error;
      res.json(data);
    } catch (error) {
      next(error);
    }
  });

  router.delete('/conversations/:id', async (req, res, next) => {
    try {
      const { user, container } = getAuthed(req);
      const { error } = await container.supabaseAdmin
        .from('conversations')
        .update({ status: 'deleted' })
        .eq('id', req.params.id)
        .eq('user_id', user!.id);
      if (error) throw error;
      res.status(204).send();
    } catch (error) {
      next(error);
    }
  });

  router.get('/conversations/:id/messages', async (req, res, next) => {
    try {
      const { user, container } = getAuthed(req);
      const { data, error } = await container.supabaseAdmin
        .from('messages')
        .select('*')
        .eq('conversation_id', req.params.id)
        .eq('user_id', user!.id)
        .order('created_at', { ascending: true });
      if (error) throw error;
      res.json({ items: data ?? [] });
    } catch (error) {
      next(error);
    }
  });

  router.get('/conversations/:id/export', async (req, res, next) => {
    try {
      const { user, container } = getAuthed(req);
      const { data: conversation, error: cErr } = await container.supabaseAdmin
        .from('conversations')
        .select('*')
        .eq('id', req.params.id)
        .eq('user_id', user!.id)
        .single();
      if (cErr) throw cErr;
      const { data: messages, error: mErr } = await container.supabaseAdmin
        .from('messages')
        .select('*')
        .eq('conversation_id', req.params.id)
        .order('created_at', { ascending: true });
      if (mErr) throw mErr;
      res.json({
        exportedAt: new Date().toISOString(),
        version: 1,
        conversation,
        messages: messages ?? [],
      });
    } catch (error) {
      next(error);
    }
  });

  router.post('/conversations/import', async (req, res, next) => {
    try {
      const { user, container } = getAuthed(req);
      const payload = req.body as {
        conversation?: { title?: string; model_id?: string; metadata?: Record<string, unknown> };
        messages?: Array<{ role: string; content: string; metadata?: Record<string, unknown> }>;
      };
      const { data: conversation, error } = await container.supabaseAdmin
        .from('conversations')
        .insert({
          user_id: user!.id,
          title: payload.conversation?.title ?? 'Imported conversation',
          model_id: payload.conversation?.model_id ?? null,
          metadata: { ...(payload.conversation?.metadata ?? {}), imported: true },
        })
        .select('*')
        .single();
      if (error) throw error;

      const rows = (payload.messages ?? []).map((m) => ({
        id: randomUUID(),
        conversation_id: conversation.id,
        user_id: user!.id,
        role: m.role,
        content: m.content,
        metadata: m.metadata ?? {},
      }));
      if (rows.length) {
        const { error: mErr } = await container.supabaseAdmin.from('messages').insert(rows);
        if (mErr) throw mErr;
      }
      res.status(201).json({ id: conversation.id });
    } catch (error) {
      next(error);
    }
  });

  router.post('/completions', async (req, res, next) => {
    try {
      const { user, container } = getAuthed(req);
      const body = chatRequestSchema.parse(req.body);
      const { supabaseAdmin, chatOrchestrator, memoryManager, config, analytics } = container;

      let conversationId = body.conversationId;
      if (!conversationId) {
        const title = body.message.slice(0, 60) || 'New conversation';
        const { data, error } = await supabaseAdmin
          .from('conversations')
          .insert({
            user_id: user!.id,
            title,
            model_id: body.modelId ?? config.getString('LLM_MODEL', 'qwen3:8b'),
          })
          .select('id')
          .single();
        if (error) throw error;
        conversationId = data.id as string;
      }

      const activeConversationId: string = conversationId;

      const userMessageId = randomUUID();
      const now = new Date().toISOString();
      await supabaseAdmin.from('messages').insert({
        id: userMessageId,
        conversation_id: activeConversationId,
        user_id: user!.id,
        role: 'user',
        content: body.message,
        created_at: now,
      });

      await memoryManager.appendShortTerm(activeConversationId, {
        id: userMessageId,
        conversationId: activeConversationId,
        role: 'user',
        content: body.message,
        tokenCount: null,
        toolName: null,
        toolCallId: null,
        attachments: [],
        metadata: {},
        createdAt: now,
      });

      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.flushHeaders?.();

      let assistantText = '';
      let source: 'llm' | 'custom_response' = 'llm';
      let customRuleId: string | undefined;

      for await (const chunk of chatOrchestrator.run({
        userId: user!.id,
        conversationId: activeConversationId,
        message: body.message,
        model: body.modelId ?? config.getString('LLM_MODEL', 'qwen3:8b'),
        temperature: body.temperature ?? config.getNumber('LLM_TEMPERATURE', 0.7),
        maxTokens: body.maxTokens ?? config.getNumber('LLM_MAX_TOKENS', 4096),
        useRag: body.useRag,
        useMemory: body.useMemory,
        roles: [user!.role],
      })) {
        if (chunk.type === 'custom_response') {
          source = 'custom_response';
          customRuleId = String(chunk.metadata?.ruleId ?? '');
        }
        if (chunk.type === 'token' && chunk.content) assistantText += chunk.content;
        res.write(`data: ${JSON.stringify(chunk)}\n\n`);
      }

      const assistantId = randomUUID();
      const assistantNow = new Date().toISOString();
      await supabaseAdmin.from('messages').insert({
        id: assistantId,
        conversation_id: activeConversationId,
        user_id: user!.id,
        role: 'assistant',
        content: assistantText,
        metadata: { source, customRuleId },
        created_at: assistantNow,
      });

      await memoryManager.appendShortTerm(activeConversationId, {
        id: assistantId,
        conversationId: activeConversationId,
        role: 'assistant',
        content: assistantText,
        tokenCount: null,
        toolName: null,
        toolCallId: null,
        attachments: [],
        metadata: { source, customRuleId },
        createdAt: assistantNow,
      });

      await memoryManager.compressIfNeeded(activeConversationId, user!.id);
      analytics.track('chat.completion', { conversationId: activeConversationId, source, userId: user!.id });

      res.write(
        `data: ${JSON.stringify({
          type: 'done',
          metadata: { conversationId: activeConversationId, messageId: assistantId, source, customRuleId },
        })}\n\n`,
      );
      res.end();
    } catch (error) {
      next(error);
    }
  });

  return router;
}
