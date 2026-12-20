/**
 * Basit satır günlüğü (journald zaman damgasını kendisi ekler).
 * Kural: jeton, Authorization başlığı, API anahtarı ve istek gövdesi asla yazılmaz.
 */
export interface Logger {
  info(message: string): void;
  error(message: string): void;
}

export const consoleLogger: Logger = {
  info: (m) => { process.stdout.write(`${m}\n`); },
  error: (m) => { process.stderr.write(`${m}\n`); },
};

export const silentLogger: Logger = { info: () => undefined, error: () => undefined };

/** Hata nesnesinden yalnızca güvenli kısa bir özet çıkarır. */
export function errorSummary(err: unknown): string {
  if (err instanceof Error) return `${err.name}: ${err.message}`.slice(0, 300);
  return 'bilinmeyen hata';
}
