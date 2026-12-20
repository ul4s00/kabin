import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { buildDeps } from './deps.js';
import { consoleLogger, errorSummary } from './log.js';

/** Kabin sunucusu giriş noktası: `npm run server:start` */
function main(): void {
  const config = loadConfig();
  const deps = buildDeps(config, consoleLogger);
  const server = createApp(deps);

  server.listen(config.port, config.host, () => {
    consoleLogger.info(`Kabin sunucusu ${config.serverVersion} dinliyor: http://${config.host}:${config.port}`);
    consoleLogger.info(`veri: ${config.dbPath} · PWA: ${config.phoneDir} · sürümler: ${config.releasesDir}`);
    consoleLogger.info(`yapay zekâ: ${deps.assistant.configured ? `açık (${config.ai.model})` : 'yapılandırılmamış (ANTHROPIC_API_KEY yok)'}`);
  });

  let stopping = false;
  const stop = (): void => {
    if (stopping) return;
    stopping = true;
    consoleLogger.info('Kapanıyor…');
    server.close(() => {
      deps.db.close();
      process.exit(0);
    });
    setTimeout(() => server.closeAllConnections(), 5000);
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}

try {
  main();
} catch (err) {
  consoleLogger.error(`Başlatılamadı: ${errorSummary(err)}`);
  process.exit(1);
}
