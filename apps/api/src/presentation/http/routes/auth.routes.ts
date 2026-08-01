import { Router } from 'express';
import { loginSchema, registerSchema } from '@dimai/shared';
import type { AuthedRequest } from '../middleware/auth.js';
import { requireAuth } from '../middleware/auth.js';

export function createAuthRouter(): Router {
  const router = Router();

  router.post('/register', async (req, res, next) => {
    try {
      const body = registerSchema.parse(req.body);
      const { supabase, supabaseAdmin, analytics } = (req as AuthedRequest).container;
      const { data, error } = await supabase.auth.signUp({
        email: body.email,
        password: body.password,
        options: {
          data: { display_name: body.displayName ?? body.email.split('@')[0] },
        },
      });
      if (error) {
        res.status(400).json({ error: { code: 'REGISTER_FAILED', message: error.message } });
        return;
      }

      if (data.user) {
        await supabaseAdmin.from('profiles').upsert({
          id: data.user.id,
          email: body.email,
          display_name: body.displayName ?? body.email.split('@')[0],
          role: 'user',
        });
      }

      analytics.track('auth.register', { email: body.email });
      res.status(201).json({
        user: data.user,
        session: data.session,
      });
    } catch (error) {
      next(error);
    }
  });

  router.post('/login', async (req, res, next) => {
    try {
      const body = loginSchema.parse(req.body);
      const { supabase, analytics } = (req as AuthedRequest).container;
      const { data, error } = await supabase.auth.signInWithPassword({
        email: body.email,
        password: body.password,
      });
      if (error) {
        res.status(401).json({ error: { code: 'LOGIN_FAILED', message: error.message } });
        return;
      }
      analytics.track('auth.login', { email: body.email });
      res.json({ user: data.user, session: data.session });
    } catch (error) {
      next(error);
    }
  });

  router.post('/logout', requireAuth(), async (req, res, next) => {
    try {
      const { supabase } = (req as AuthedRequest).container;
      await supabase.auth.signOut();
      res.status(204).send();
    } catch (error) {
      next(error);
    }
  });

  router.post('/refresh', async (req, res, next) => {
    try {
      const refreshToken = String(req.body?.refresh_token ?? '');
      if (!refreshToken) {
        res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'refresh_token required' } });
        return;
      }
      const { supabase } = (req as AuthedRequest).container;
      const { data, error } = await supabase.auth.refreshSession({ refresh_token: refreshToken });
      if (error) {
        res.status(401).json({ error: { code: 'REFRESH_FAILED', message: error.message } });
        return;
      }
      res.json({ session: data.session, user: data.user });
    } catch (error) {
      next(error);
    }
  });

  router.get('/me', requireAuth(), async (req, res, next) => {
    try {
      const user = (req as AuthedRequest).user!;
      const { supabaseAdmin } = (req as AuthedRequest).container;
      const { data: profile } = await supabaseAdmin
        .from('profiles')
        .select('*')
        .eq('id', user.id)
        .maybeSingle();
      res.json({ user, profile });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
