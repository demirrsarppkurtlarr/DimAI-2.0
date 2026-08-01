import { Router } from 'express';
import type { AuthedRequest } from '../middleware/auth.js';

export function createHealthRouter(): Router {
  const router = Router();

  router.get('/health', async (req, res) => {
    const { llmManager, config } = (req as AuthedRequest).container;
    const llmHealthy = await llmManager.getProvider().health().catch(() => false);
    res.status(llmHealthy ? 200 : 503).json({
      status: llmHealthy ? 'ok' : 'degraded',
      app: config.getString('APP_NAME', 'DimAI'),
      version: config.getString('APP_VERSION', '2.0.0'),
      llm: {
        provider: llmManager.getProvider().id,
        healthy: llmHealthy,
        model: config.getString('LLM_MODEL', 'qwen3:8b'),
      },
      time: new Date().toISOString(),
    });
  });

  router.get('/ready', (_req, res) => {
    res.json({ ready: true });
  });

  return router;
}
