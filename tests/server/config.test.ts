import { describe, expect, it } from 'vitest';
import { loadConfig } from '../../server/src/config';

describe('sunucu: ayarlar', () => {
  it('varsayılanlar', () => {
    const c = loadConfig({}, '/srv/kabin');
    expect(c).toMatchObject({ port: 8787, host: '127.0.0.1', dataDir: '/srv/kabin/data', dbPath: '/srv/kabin/data/kabin.db',
      phoneDir: '/srv/kabin/dist-phone', releasesDir: '/srv/kabin/data/releases' });
    expect(c.corsOrigins).toEqual(['https://appassets.androidplatform.net', 'http://localhost:5180', 'http://localhost:5190']);
    expect(c.ai).toMatchObject({ apiKey: null, model: 'claude-haiku-5-5', maxTokens: 1024 });
  });

  it('ortam değişkenleri okunur, boş anahtar yok sayılır', () => {
    const c = loadConfig({ KABIN_PORT: '9000', KABIN_DATA_DIR: '/var/lib/kabin', ANTHROPIC_API_KEY: '  ', KABIN_AI_MAX_TOKENS: '256' }, '/x');
    expect(c).toMatchObject({ port: 9000, dbPath: '/var/lib/kabin/kabin.db', releasesDir: '/var/lib/kabin/releases' });
    expect(c.ai).toMatchObject({ apiKey: null, maxTokens: 256 });
  });

  it('geçersiz sayı açık bir hatayla durdurur', () => {
    expect(() => loadConfig({ KABIN_PORT: 'abc' }, '/x')).toThrow(/KABIN_PORT/);
    expect(() => loadConfig({ KABIN_AI_MAX_TOKENS: '10' }, '/x')).toThrow(/KABIN_AI_MAX_TOKENS/);
  });
});
