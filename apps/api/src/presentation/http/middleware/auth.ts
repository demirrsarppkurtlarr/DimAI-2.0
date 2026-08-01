import type { NextFunction, Request, Response } from 'express';
import type { Role } from '@dimai/shared';
import { hasAtLeastRole } from '@dimai/shared';
import type { AppContainer } from '../../../infrastructure/di/container.js';

export interface AuthedRequest extends Request {
  user?: {
    id: string;
    email: string;
    role: Role;
    accessToken: string;
  };
  container: AppContainer;
}

export function getAuthed(req: Request): AuthedRequest {
  return req as unknown as AuthedRequest;
}

export function attachContainer(container: AppContainer) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    (req as AuthedRequest).container = container;
    next();
  };
}

export function requireAuth() {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const authHeader = req.header('authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Missing bearer token' } });
      return;
    }
    const token = authHeader.slice('Bearer '.length).trim();
    const { supabaseAdmin, logger } = (req as AuthedRequest).container;

    const { data, error } = await supabaseAdmin.auth.getUser(token);
    if (error || !data.user) {
      logger.warn('auth failed', { error: error?.message });
      res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Invalid token' } });
      return;
    }

    const { data: profile } = await supabaseAdmin
      .from('profiles')
      .select('role, email, display_name, is_active')
      .eq('id', data.user.id)
      .maybeSingle();

    if (profile && profile.is_active === false) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Account disabled' } });
      return;
    }

    (req as AuthedRequest).user = {
      id: data.user.id,
      email: profile?.email ?? data.user.email ?? '',
      role: (profile?.role as Role) ?? 'user',
      accessToken: token,
    };
    next();
  };
}

export function requireRole(minRole: Role) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const user = (req as AuthedRequest).user;
    if (!user) {
      res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Not authenticated' } });
      return;
    }
    if (!hasAtLeastRole(user.role, minRole)) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: `Requires role ${minRole}` } });
      return;
    }
    next();
  };
}

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction): void {
  const message = err instanceof Error ? err.message : 'Internal server error';
  const status = typeof err === 'object' && err && 'status' in err ? Number((err as { status: number }).status) : 500;
  res.status(Number.isFinite(status) ? status : 500).json({
    error: {
      code: 'INTERNAL_ERROR',
      message,
    },
  });
}
