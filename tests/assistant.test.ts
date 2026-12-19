import { describe, expect, it } from 'vitest';
import { Assistant } from '../src/core/assistant/Assistant';
import { OfflineProvider } from '../src/core/assistant/OfflineProvider';
import { ServerProvider } from '../src/core/assistant/ServerProvider';
import { KvMemory } from '../src/core/assistant/memory';
import { normalizeTr } from '../src/core/assistant/normalize';
import type { AssistantContext } from '../src/core/assistant/types';
import { MemoryStore } from '../src/core/store/kv';
import { TripComputer } from '../src/core/trip/TripComputer';
import { emptySensors, type TelemetrySample } from '../src/core/types';

function ctx(over: Partial<TelemetrySample> = {}, dtcs: string[] = [], online = false): AssistantContext {
  const s: TelemetrySample = { ...emptySensors(), t: 0, origin: 'sim', speedKmh: 50, rpm: 1800, coolantC: 90, batteryV: 14.1, ...over };
  return {
    origin: 'sim', latest: () => s, trip: () => ({ ...TripComputer.empty(0), fuelMethod: 'maf-diesel', avgL100: 5.4, instL100: 4.2, fuelL: 1 }),
    dtcs: async () => dtcs, maintenance: () => [], memory: new KvMemory(new MemoryStore()),
    now: () => new Date('2026-12-19T08:05:00'), online: () => online, driving: () => true,
  };
}

const assistant = new Assistant([new OfflineProvider()]);
const ask = (text: string, c = ctx()) => assistant.ask(text, c);

describe('Türkçe normalleştirme', () => {
  it('büyük İ ve özel karakterler', () => {
    expect(normalizeTr('MOTOR SICAKLIĞI KAÇ?')).toBe('motor sicakligi kac');
    expect(normalizeTr("İşe gidelim, Kadıköy'e!")).toBe('ise gidelim kadikoye');
  });
});

describe('çevrimdışı asistan', () => {
  it('motor sıcaklığını yorumlar', async () => {
    expect((await ask('Motor sıcaklığı kaç?')).text).toContain('normal');
    const hot = await ask('hararet var mı', ctx({ coolantC: 112 }));
    expect(hot.intent).toBe('vehicle.coolant');
    expect(hot.text).toContain('yüksek');
    expect((await ask('motor sıcaklığı', ctx({ coolantC: 40 }))).text).toContain('ısınmadı');
  });
  it('akü şarj sorunu', async () => {
    expect((await ask('akü nasıl', ctx({ batteryV: 12.6 }))).text).toContain('dinamo');
  });
  it('yakıt ve tahmin notu', async () => {
    const r = await ask('ortalama yakıt tüketimi ne');
    expect(r.text).toContain('5,4');
    expect(r.text).toContain('kalibre');
  });
  it('arıza kodları, sürüşte ekran açmaz', async () => {
    const r = await ask('arıza var mı', ctx({}, ['P0217']));
    expect(r.text).toContain('P0217');
    expect(r.text).toContain('ciddi');
    expect(r.actions).toEqual([]);
    expect((await ask('arıza var mı')).text).toContain('yok');
  });
  it('hafıza ve navigasyon', async () => {
    const c = ctx();
    expect((await ask('eve git', c)).text).toContain('bilmiyorum');
    await ask('Evim Kadıköy Moda', c);
    expect(c.memory.get('home')).toBe('Kadıköy Moda');
    expect((await ask('evim nerede', c)).text).toContain('Kadıköy Moda');
    const go = await ask('eve gidelim', c);
    expect(go.actions).toEqual([{ type: 'navigate', destination: 'Kadıköy Moda' }]);
    const any = await ask("Ankara'ya git", c);
    expect(any.actions).toEqual([{ type: 'navigate', destination: 'Ankara' }]);
  });
  it('medya ve tema', async () => {
    expect((await ask('müziği durdur')).actions).toEqual([{ type: 'media', command: 'pause' }]);
    expect((await ask('sonraki şarkıya geç')).actions).toEqual([{ type: 'media', command: 'next' }]);
    expect((await ask('müzik çal')).actions).toEqual([{ type: 'media', command: 'play' }]);
    expect((await ask('gece moduna geç')).actions).toEqual([{ type: 'theme', mode: 'night' }]);
  });
  it('bilinmeyen komut, çevrimdışı açıklama', async () => {
    const r = await ask('bana bir şiir oku');
    expect(r.provider).toBe('fallback');
    expect(r.text).toContain('çevrimdışı');
  });
});

describe('sunucu sağlayıcısı', () => {
  it('çevrimiçiyken bilinmeyeni sunucuya sorar, anahtar istemcide yok', async () => {
    let sent: { url: string; auth: string | null } | null = null;
    const fakeFetch = (async (url: string, init: RequestInit) => {
      sent = { url, auth: new Headers(init.headers).get('authorization') };
      return new Response(JSON.stringify({ text: 'Merhaba' }), { status: 200 });
    }) as unknown as typeof fetch;
    const a = new Assistant([new OfflineProvider(), new ServerProvider({ baseUrl: () => 'https://srv/', deviceToken: () => 'cihaz-jetonu', fetchImpl: fakeFetch })]);
    const r = await a.ask('bana bir şiir oku', ctx({}, [], true));
    expect(r).toMatchObject({ text: 'Merhaba', provider: 'server' });
    expect(sent).toEqual({ url: 'https://srv/v1/assistant', auth: 'Bearer cihaz-jetonu' });
  });
  it('sunucu hatasında geri dönüş', async () => {
    const failing = (async () => { throw new Error('ağ yok'); }) as unknown as typeof fetch;
    const a = new Assistant([new ServerProvider({ baseUrl: () => 'https://srv', deviceToken: () => 'x', fetchImpl: failing })]);
    expect((await a.ask('merhaba', ctx({}, [], true))).provider).toBe('fallback');
  });
});
