import { describe, expect, it } from 'vitest';
import type { AssistantRequest, AssistantResponse, MaintenanceState, ParkLocation, RelayRequest, VehicleSnapshot } from '../src/shared/api';
import type { TripRecord } from '../src/core/trip/TripComputer';
import { ApiBackend, type Backend } from '../phone/src/backend';
import { ApiClient, ApiFailure, type FetchFn } from '../phone/src/api';
import { Conversation, failureText } from '../phone/src/assistant/conversation';
import { localAnswer } from '../phone/src/assistant/local';
import { DemoBackend } from '../phone/src/demo';
import { emptyState, type AppState } from '../phone/src/state';
import { MemoryStringStore } from '../phone/src/storage';

const NOW = Date.UTC(2026, 11, 20, 9, 0, 0);
const MIN = 60_000;

function snap(over: Partial<VehicleSnapshot> = {}): VehicleSnapshot {
  return {
    speedKmh: 0, rpm: 0, coolantC: 88, intakeC: null, batteryV: 14.1, engineLoadPct: null, throttlePct: null,
    mafGs: null, mapKpa: null, fuelRateLh: null, at: NOW - MIN, origin: 'real', connected: true, ignitionOn: true,
    odometerKm: 98_420, alerts: [], dtcs: ['P0299'], trip: null, ...over,
  };
}

const fetched = <T>(data: T) => ({ value: { data, fetchedAt: NOW, offline: false }, error: null, failure: null });

function state(over: { snapshot?: VehicleSnapshot | null; trips?: TripRecord[]; maintenance?: MaintenanceState | null; park?: ParkLocation | null; origin?: 'real' | 'sim' } = {}): AppState {
  const s = emptyState();
  return {
    ...s, origin: over.origin ?? 'real',
    snapshot: fetched(over.snapshot === undefined ? snap() : over.snapshot),
    trips: fetched(over.trips ?? []),
    maintenance: fetched(over.maintenance ?? null),
    park: fetched(over.park ?? null),
  };
}

class FakeBackend {
  readonly demo = false;
  asked: AssistantRequest[] = [];
  relayed: RelayRequest[] = [];
  deliverAfter = 1;
  private polls = 0;
  fail: ApiFailure | null = null;
  async ask(req: AssistantRequest): Promise<AssistantResponse> {
    this.asked.push(req);
    if (this.fail) throw this.fail;
    return { text: `Yanıt: ${req.utterance}`, provider: 'anthropic', context: { origin: req.origin ?? 'real', snapshotAt: NOW } };
  }
  async relay(req: RelayRequest) { this.relayed.push(req); return { id: 7, expiresAt: Date.now() + 5000 }; }
  async relayStatus(id: number) { this.polls++; return { id, deliveredAt: this.polls >= this.deliverAfter ? NOW : null, expiresAt: Date.now() + 5000 }; }
}

function conv(b: FakeBackend, st: AppState = state(), store = new MemoryStringStore()) {
  return new Conversation({ backend: () => b as unknown as Backend, state: () => st, store, now: () => NOW, pollMs: 1 });
}

describe('telefon asistanı: telefonda yanıt', () => {
  it('araç verisi soruları telefonda, kayıt eskiyse yaşı söylenir; diğerleri null', async () => {
    const r = await localAnswer('P0299 ne demek', state(), NOW);
    expect(r?.intent).toBe('dtc.explain');
    expect(r?.text).toContain('Turbo basıncı düşük');
    expect((await localAnswer('motor sıcaklığı kaç', state(), NOW))?.text).toContain('88 derece');
    const old = await localAnswer('akü nasıl', state({ snapshot: snap({ at: NOW - 3 * 3_600_000 }) }), NOW);
    expect(old?.text).toMatch(/^Son kayda göre \(3 saat önce\)/);
    // Kafa ünitesine özgü komutlar ve genel sorular telefonda yanıtlanmaz
    expect(await localAnswer('eve git', state(), NOW)).toBeNull();
    expect(await localAnswer('müziği durdur', state(), NOW)).toBeNull();
    expect(await localAnswer('uzun yolda nelere dikkat etmeliyim', state(), NOW)).toBeNull();
    // Anlık durum yoksa anlık durum soruları sunucuya kalır
    expect(await localAnswer('motor sıcaklığı', state({ snapshot: null }), NOW)).toBeNull();
  });

  it('park yeri, son yolculuk ve bakım sunucu kayıtlarından', async () => {
    const st = state({
      park: { lat: 40.98862, lon: 29.02705, accuracyM: 8, at: NOW - 20 * MIN, source: 'headunit', note: 'B2 katı' },
      trips: [{ id: 't', origin: 'real', startedAt: NOW - 3_600_000, endedAt: NOW - 3_000_000, durationS: 600, movingS: 500, idleS: 100,
        distanceKm: 7.5, fuelL: 0.4, maxKmh: 80, avgKmh: 45, avgL100: 5.3, fuelMethod: 'maf-diesel', maxCoolantC: 90 }],
      maintenance: { origin: 'real', odometerKm: 98_000, updatedAt: NOW, items: [
        { id: 'oil', title: 'Motor yağı', intervalKm: 15000, intervalMonths: null, lastKm: 84_000, lastDate: null }] },
    });
    expect((await localAnswer('arabayı nereye park ettim', st, NOW))?.text).toContain('B2 katı');
    expect((await localAnswer('son yolculuğum', st, NOW))?.text).toContain('7,5 km');
    // Kilometre: anlık durum (98.420) bakım defterinden (98.000) yeni
    expect((await localAnswer('yağ değişimine kaç km kaldı', st, NOW))?.text).toContain('580 km kaldı');
  });
});

describe('telefon asistanı: sohbet', () => {
  it('önce telefonda yanıt, sonra sunucu; ilk soruda yeni sohbet, kaynak gider', async () => {
    const b = new FakeBackend();
    const c = conv(b, state({ origin: 'sim', snapshot: snap({ origin: 'sim' }) }));
    await c.ask('P0299 ne demek?');
    expect(b.asked).toHaveLength(0);
    expect(c.messages.map((m) => [m.role, m.source])).toEqual([['user', undefined], ['assistant', 'local']]);
    await c.ask('Turbo neden bozulur?');
    expect(b.asked[0]).toEqual({ utterance: 'Turbo neden bozulur?', driving: false, vehicle: null, memory: {}, origin: 'sim', newConversation: true });
    expect(c.messages[3]).toMatchObject({ role: 'assistant', source: 'ai', origin: 'sim', text: 'Yanıt: Turbo neden bozulur?' });
    await c.ask('Peki ne yapmalıyım?');
    expect(b.asked[1].newConversation).toBeUndefined();
    // Telefonda yanıtlanan soruyu yapay zekâya zorla sor
    await c.ask('P0299 ne demek?', true);
    expect(b.asked).toHaveLength(3);
    c.reset();
    expect(c.messages).toEqual([]);
    await c.ask('Merhaba');
    expect(b.asked[3].newConversation).toBe(true);
  });

  it('sohbet ve ayar saklanır; yarım kalan seslendirme yeniden açılışta izlenmez', async () => {
    const store = new MemoryStringStore();
    const b = new FakeBackend();
    const c = conv(b, state(), store);
    c.setAutoRelay(true);
    await c.ask('Merhaba');
    const again = conv(b, state(), store);
    expect(again.autoRelay).toBe(true);
    expect(again.messages.map((m) => m.text)).toEqual(['Merhaba', 'Yanıt: Merhaba']);
    expect(again.messages[1].relay?.state).not.toBe('queued');
  });

  it('ünitede seslendir: soru ile gönderir, ünite alınca "okundu"', async () => {
    const b = new FakeBackend();
    b.deliverAfter = 2;
    const c = conv(b);
    await c.ask('Lastik basıncı kaç olmalı?');
    const reply = c.messages[1];
    const states: string[] = [];
    c.onChange(() => { const st = c.messages[1].relay?.state; if (st && states[states.length - 1] !== st) states.push(st); });
    await c.relay(reply.id);
    expect(b.relayed).toEqual([{ text: 'Yanıt: Lastik basıncı kaç olmalı?', question: 'Lastik basıncı kaç olmalı?' }]);
    expect(states).toEqual(['sending', 'queued', 'delivered']);
  });

  it('otomatik seslendirme açıksa yanıt kendiliğinden gider; hata yanıtı gitmez', async () => {
    const b = new FakeBackend();
    const c = conv(b);
    c.setAutoRelay(true);
    await c.ask('Merhaba');
    await new Promise((r) => setTimeout(r, 20));
    expect(b.relayed).toHaveLength(1);
    b.fail = new ApiFailure('offline', 'x');
    await c.ask('Tekrar');
    await new Promise((r) => setTimeout(r, 20));
    expect(b.relayed).toHaveLength(1);
    expect(c.messages[3]).toMatchObject({ source: 'error', retry: 'Tekrar' });
    expect(c.messages[3].text).toContain('ulaşılamadı');
  });

  it('hata metinleri: yapılandırılmamış, eşleşmemiş, sınır', () => {
    const notConf = new ApiFailure('http', 'x', 503);
    notConf.code = 'ai_not_configured';
    expect(failureText(notConf).text).toContain('yapılandırılmamış');
    expect(failureText(new ApiFailure('unpaired', 'x'))).toMatchObject({ action: 'settings' });
    expect(failureText(new ApiFailure('http', 'Çok sık soru soruldu; 12 sn sonra tekrar dene.', 429)).text).toContain('12 sn');
  });
});

describe('telefon asistanı: arka uçlar', () => {
  it('ApiBackend: asistan ve seslendirme uçları, hata kodu taşınır', async () => {
    const calls: { url: string; method: string; body: unknown }[] = [];
    const fetchFn: FetchFn = async (url, init) => {
      calls.push({ url, method: String(init.method), body: init.body ? JSON.parse(String(init.body)) : null });
      if (url.endsWith('/v1/assistant')) return new Response(JSON.stringify({ error: 'ai_not_configured', message: 'Yok' }), { status: 503 });
      if (url.endsWith('/relay')) return new Response(JSON.stringify({ id: 3, expiresAt: 1 }), { status: 202 });
      return new Response(JSON.stringify({ id: 3, deliveredAt: null, expiresAt: 1 }), { status: 200 });
    };
    const b = new ApiBackend(new ApiClient({ baseUrl: 'https://k.test', token: 't', store: new MemoryStringStore(), fetch: fetchFn }));
    await expect(b.ask({ utterance: 'a', driving: false, vehicle: null, memory: {} })).rejects.toMatchObject({ status: 503, code: 'ai_not_configured' });
    expect(await b.relay({ text: 'merhaba' })).toEqual({ id: 3, expiresAt: 1 });
    expect(await b.relayStatus(3)).toEqual({ id: 3, deliveredAt: null, expiresAt: 1 });
    expect(calls.map((c) => `${c.method} ${c.url}`)).toEqual([
      'POST https://k.test/v1/assistant', 'POST https://k.test/v1/assistant/relay', 'GET https://k.test/v1/assistant/relay/3',
    ]);
  });

  it('örnek mod: sahte yanıt ve sahte teslim', async () => {
    const d = new DemoBackend();
    const r = await d.ask({ utterance: 'Uzun yola çıkacağım', driving: false, vehicle: null, memory: {}, origin: 'real' });
    expect(r.provider).toBe('demo');
    expect(r.text).toContain('lastik');
    expect(r.context?.origin).toBe('real');
    const acc = await d.relay({ text: 'x' });
    expect((await d.relayStatus(acc.id)).deliveredAt).toBeNull();
  });
});
