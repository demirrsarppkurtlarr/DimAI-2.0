import { Router } from 'express';
import type { AuthedRequest } from '../middleware/auth.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

export function createAdminRouter(): Router {
  const router = Router();
  router.use(requireAuth(), requireRole('moderator'));

  router.get('/custom-responses', async (req, res, next) => {
    try {
      const { customResponses } = (req as AuthedRequest).container;
      res.json({ items: customResponses.listRules() });
    } catch (error) {
      next(error);
    }
  });

  router.post('/custom-responses/reload', requireRole('admin'), async (req, res, next) => {
    try {
      const { customResponses, analytics } = (req as AuthedRequest).container;
      await customResponses.reload();
      analytics.track('admin.custom_responses_reload', {
        actor: (req as AuthedRequest).user?.id,
      });
      res.json({ ok: true, count: customResponses.listRules().length });
    } catch (error) {
      next(error);
    }
  });

  router.get('/models', async (req, res, next) => {
    try {
      const { modelLoader, llmManager } = (req as AuthedRequest).container;
      const healthy = await llmManager.getProvider().health();
      res.json({
        healthy,
        provider: llmManager.getProvider().id,
        catalog: modelLoader.listCatalog(),
      });
    } catch (error) {
      next(error);
    }
  });

  router.get('/users', requireRole('admin'), async (req, res, next) => {
    try {
      const { supabaseAdmin } = (req as AuthedRequest).container;
      const { data, error } = await supabaseAdmin
        .from('profiles')
        .select('id, email, display_name, role, is_active, created_at, last_seen_at')
        .order('created_at', { ascending: false })
        .limit(200);
      if (error) throw error;
      res.json({ items: data ?? [] });
    } catch (error) {
      next(error);
    }
  });

  router.patch('/users/:id/role', requireRole('admin'), async (req, res, next) => {
    try {
      const role = String(req.body?.role ?? '');
      if (!['admin', 'moderator', 'user'].includes(role)) {
        res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'Invalid role' } });
        return;
      }
      const { supabaseAdmin, analytics } = (req as AuthedRequest).container;
      const { data, error } = await supabaseAdmin
        .from('profiles')
        .update({ role })
        .eq('id', req.params.id)
        .select('*')
        .single();
      if (error) throw error;
      analytics.track('admin.role_change', {
        actor: (req as AuthedRequest).user?.id,
        target: req.params.id,
        role,
      });
      res.json(data);
    } catch (error) {
      next(error);
    }
  });

  router.get('/analytics', requireRole('admin'), async (req, res, next) => {
    try {
      const { analytics, supabaseAdmin } = (req as AuthedRequest).container;
      const { data, error } = await supabaseAdmin
        .from('analytics_events')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(200);
      if (error) {
        res.json({ buffer: analytics.snapshot(), db: [] });
        return;
      }
      res.json({ buffer: analytics.snapshot(), db: data ?? [] });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
