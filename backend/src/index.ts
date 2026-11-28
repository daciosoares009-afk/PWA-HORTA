import { getConfig, openDatabase } from './config';
import { bootstrap } from './bootstrap';
import { createApplication } from './app';

async function main() {
  const config = getConfig();
  const closeDatabase = await openDatabase();
  await bootstrap(config);
  const { httpServer, io } = createApplication({
    origin: config.FRONTEND_ORIGIN,
    production: config.NODE_ENV === 'production',
  });
  httpServer.listen(config.PORT, config.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1', () =>
    console.log(`AgroSense API: http://localhost:${config.PORT} · banco ${config.DATABASE_MODE}`),
  );
  let closing = false;
  const shutdown = async () => {
    if (closing) return;
    closing = true;
    await new Promise<void>((resolve) => io.close(() => resolve()));
    await closeDatabase();
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());
}
main().catch(() => {
  console.error(
    'Inicialização interrompida. Verifique .env, MongoDB e docs/INSTALACAO.md. Nenhuma credencial foi registrada.',
  );
  process.exit(1);
});
