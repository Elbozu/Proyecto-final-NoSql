import { createApp } from './app.js';
import { connectDatabase, disconnectDatabase } from './config/db.js';
import { env } from './config/env.js';
import { connectRedis, disconnectRedis } from './config/redis.js';

async function bootstrap() {
  await connectDatabase();
  console.log('[MongoDB] Conectado correctamente');

  await connectRedis();
  console.log('[Redis] Cliente inicializado');

  const app = createApp();
  const server = app.listen(env.port, () => {
    console.log(`[API] Servidor escuchando en http://localhost:${env.port}`);
    console.log(`[Docs] Swagger UI disponible en http://localhost:${env.port}/api-docs`);
  });

  const shutdown = async (signal) => {
    console.log(`\n[System] Señal ${signal} recibida. Cerrando servidor...`);
    server.close(async () => {
      await Promise.allSettled([disconnectDatabase(), disconnectRedis()]);
      process.exit(0);
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

bootstrap().catch((err) => {
  console.error('[Fatal] Error al iniciar la aplicación:', err);
  process.exit(1);
});
