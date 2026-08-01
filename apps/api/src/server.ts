import { createContainer } from './infrastructure/di/container.js';
import { createApp } from './app.js';

async function main(): Promise<void> {
  const container = await createContainer();
  const app = createApp(container);
  const host = container.config.getString('API_HOST', '0.0.0.0');
  const port = container.config.getNumber('API_PORT', 4000);

  const server = app.listen(port, host, () => {
    container.logger.info('DimAI API listening', { host, port });
  });

  const shutdown = async (signal: string) => {
    container.logger.info('Shutting down', { signal });
    server.close();
    await container.analytics.flush();
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
