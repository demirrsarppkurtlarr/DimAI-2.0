import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import rateLimit from 'express-rate-limit';
import type { AppContainer } from './infrastructure/di/container.js';
import { attachContainer, errorHandler } from './presentation/http/middleware/auth.js';
import { createAuthRouter } from './presentation/http/routes/auth.routes.js';
import { createChatRouter } from './presentation/http/routes/chat.routes.js';
import { createAdminRouter } from './presentation/http/routes/admin.routes.js';
import { createRagRouter } from './presentation/http/routes/rag.routes.js';
import { createHealthRouter } from './presentation/http/routes/health.routes.js';

export function createApp(container: AppContainer) {
  const app = express();
  const origins = container.config.get<string[]>('CORS_ORIGINS') ?? ['http://localhost:3000'];

  app.set('trust proxy', 1);
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.use(
    cors({
      origin: origins,
      credentials: true,
    }),
  );
  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: true }));
  app.use(morgan(container.config.getString('NODE_ENV') === 'production' ? 'combined' : 'dev'));
  app.use(attachContainer(container));

  app.use(
    rateLimit({
      windowMs: container.config.getNumber('RATE_LIMIT_WINDOW_MS', 60000),
      max: container.config.getNumber('RATE_LIMIT_MAX_REQUESTS', 120),
      standardHeaders: true,
      legacyHeaders: false,
    }),
  );

  const chatLimiter = rateLimit({
    windowMs: container.config.getNumber('RATE_LIMIT_WINDOW_MS', 60000),
    max: container.config.getNumber('RATE_LIMIT_CHAT_MAX', 30),
    standardHeaders: true,
    legacyHeaders: false,
  });

  app.use(createHealthRouter());
  app.use('/api/auth', createAuthRouter());
  app.use('/api/chat', chatLimiter, createChatRouter());
  app.use('/api/rag', createRagRouter());
  app.use('/api/admin', createAdminRouter());

  app.use(errorHandler);
  return app;
}
