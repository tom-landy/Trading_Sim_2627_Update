import { createApp } from './app.js';

const instance = createApp();

instance.httpServer.listen(instance.config.port, () => {
  console.log(`Bexhill Trading Simulation listening on port ${instance.config.port}`);
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    instance
      .close()
      .catch((err) => console.error('Shutdown error:', err))
      .finally(() => process.exit(0));
  });
}
