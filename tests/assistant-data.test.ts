import { describe, expect, it, vi } from 'vitest';
import { Assistant } from '../src/core/assistant/Assistant';
import { averageL100 } from '../src/core/assistant/dataRules';
import { KvMemory } from '../src/core/assistant/memory';
import { OfflineProvider } from '../src/core/assistant/OfflineProvider';
import { whenText } from '../src/core/assistant/ruleKit';
import type { AssistantContext, ParkInfo } from '../src/core/assistant/types';
import {
  AssistantVoice, loadVoicePrefs, saveVoicePrefs, type BrowserSpeech, type NativeSpeech,
} from '../src/core/assistant/voice';
import { dueInfo, type MaintenanceItem } from '../src/core/maintenance/maintenance';
import { MemoryStore } from '../src/core/store/kv';
import { TripComputer, type TripRecord } from '../src/core/trip/TripComputer';
import { emptySensors, type TelemetrySample } from '../src/core/types';

const NOW = new Date('2026-12-19T20:05:00');
const H = 3_600_000;

function trip(id: string, endedAgoH: number, km: number, l100: number | null): TripRecord {
  const endedAt = NOW.getTime() - endedAgoH * H;
  return {
    id, origin: 'sim', startedAt: endedAt - 1_380_000, endedAt, durationS: 1380, movingS: 1200, idleS: 180,
    distanceKm: km, fuelL: l100 === null ? 0 : (km * l100) / 100, maxKmh: 90, avgKmh: 40, avgL100: l100,
    fuelMethod: l100 === null ? 'none' : 'maf-diesel', maxCoolantC: 90,
  };
}

const ITEMS: MaintenanceItem[] = [
  { id: 'oil', title: 'Motor yağı ve yağ filtresi', intervalKm: 15000, intervalMonths: 12, lastKm: 90_000, lastDate: '2026-06-01' },
  { id: 'timing-belt', title: 'Triger kayışı seti', intervalKm: 120000, intervalMonths: 72, lastKm: null, lastDate: null },
  { id: 'cabin-filter', title: 'Polen filtresi', intervalKm: 15000, intervalMonths: 12, lastKm: 80_000, lastDate: '2025-10-01' },
];

interface Opts { dtcs?: string[]; trips?: TripRecord[]; park?: ParkInfo | null; activeTrip?: boolean; odo?: number }

function ctx(o: Opts = {}): AssistantContext {
  const s: TelemetrySample = { ...emptySensors(), t: 0, origin: 'sim', speedKmh: 0, rpm: 800, coolantC: 85, batteryV: 14 };
  return {
    origin: 'sim', latest: () => s,
    trip: () => (o.activeTrip ? { ...TripComputer.empty(0), fuelMethod: 'maf-diesel', avgL100: 5.4, instL100: 4.2, fuelL: 1, distanceKm: 18 } : null),
    dtcs: async () => o.dtcs ?? [],
    maintenance: () => ITEMS.map((it) => dueInfo(it, o.odo ?? 104_100, NOW.getTime())),
    memory: new KvMemory(new MemoryStore()), now: () => NOW, online: () => false, driving: () => false,
    trips: () => o.trips ?? [trip('a', 2, 12.4, 5.1), trip('b', 26, 38.2, 4.6), trip('c', 24 * 10, 6.1, 6.8)],
    parking: async () => (o.park === undefined ? { lat: 40.98862, lon: 29.02705, at: NOW.getTime() - 20 * 60_000, accuracyM: 8, note: 'B2 katı' } : o.park),
  };
}

const assistant = new Assistant([new OfflineProvider()]);
const ask = (text: string, c = ctx()) => assistant.ask(text, c);

describe('çevrimdışı asistan: yeni niyetler', () => {
  it('arıza kodu açıklama: söylenen kod ya da kayıtlı kodlar', async () => {
    const r = await ask('P0299 ne demek?');
    expect(r.intent).toBe('dtc.explain');
    expect(r.text).toContain('P0299: Turbo basıncı düşük');
    expect((await ask('p 0217 nedir')).text).toContain('aşırı ısınma');
    expect((await ask('P1234 ne anlama geliyor')).text).toContain('doğrulanmalı');
    const stored = await ask('arıza kodunu açıkla', ctx({ dtcs: ['P0101'] }));
    expect(stored.text).toContain('P0101');
    expect((await ask('arıza kodu ne demek')).text).toContain('Kayıtlı arıza kodu yok');
    // Kodsuz arıza sorusu eski niyette kalır
    expect((await ask('arıza var mı', ctx({ dtcs: ['P0101'] }))).intent).toBe('vehicle.dtc');
  });

  it('son yolculuk', async () => {
    const r = await ask('Son yolculuğum nasıldı?');
    expect(r.intent).toBe('trip.last');
    expect(r.text).toBe('Son yolculuk bugün 18:05\'te bitti: 12,4 km, 23 dakika, ortalama 5,1 litre/100 km.');
    expect((await ask('son yolculuk', ctx({ trips: [] }))).text).toBe('Kayıtlı yolculuk yok.');
  });

  it('yakıt: süren yolculuk yoksa son yolculuk; geçmiş ortalaması mesafe ağırlıklı', async () => {
    const now = await ask('yakıt tüketimi ne');
    expect(now.intent).toBe('vehicle.fuel');
    expect(now.text).toContain('Şu an süren yolculuk yok');
    expect(now.text).toContain('5,1');
    expect((await ask('yakıt tüketimi ne', ctx({ activeTrip: true }))).text).toContain('5,4');

    const hist = await ask('son yolculuklarda ortalama yakıt tüketimi');
    expect(hist.intent).toBe('fuel.history');
    const avg = averageL100([trip('a', 2, 12.4, 5.1), trip('b', 26, 38.2, 4.6), trip('c', 240, 6.1, 6.8)]);
    expect(avg?.count).toBe(3);
    expect(hist.text).toContain(`ortalama ${avg?.l100.toLocaleString('tr-TR', { maximumFractionDigits: 1, minimumFractionDigits: 1 })}`);
    const week = await ask('bu hafta ortalama tüketim ne');
    expect(week.text).toContain('Son 7 günde 51 km');
    expect((await ask('genel yakıt ortalaması', ctx({ trips: [trip('x', 1, 5, null)] }))).text).toContain('yakıt verisi olan yolculuk yok');
  });

  it('bakıma kalan km: kalem adıyla ya da en yakın kalem', async () => {
    const oil = await ask('Yağ değişimine kaç km kaldı?');
    expect(oil.intent).toBe('maintenance.left');
    expect(oil.text).toContain('Motor yağı ve yağ filtresi: yaklaşık 900 km kaldı');
    expect(oil.text).toContain('Yaklaşıyor');
    expect((await ask('triger kayışına ne kadar var')).text).toContain('son değişim kaydı yok');
    expect((await ask('polen filtresi ne zaman')).text).toContain('Değiştirme zamanı geldi');
    const any = await ask('bakıma kaç kilometre kaldı');
    expect(any.intent).toBe('maintenance.left');
    expect(any.text).toContain('km');
    // "kaç km" hız sorusuna düşmez
    expect((await ask('servise kaç km var')).intent).toBe('maintenance.left');
  });

  it('park yeri', async () => {
    const r = await ask('Arabayı nereye park ettim?');
    expect(r.intent).toBe('park.where');
    expect(r.text).toContain('20 dakika önce park edildi');
    expect(r.text).toContain('B2 katı');
    expect(r.text).toContain('40,9886 kuzey');
    expect((await ask('aracım nerede', ctx({ park: null }))).text).toBe('Kayıtlı park konumu yok.');
  });

  it('eski niyetler bozulmadı', async () => {
    expect((await ask('müziği durdur')).intent).toBe('media.pause');
    expect((await ask('hızım kaç')).intent).toBe('vehicle.speed');
    expect((await ask('sıradaki bakım')).intent).toBe('maintenance.next');
    expect((await ask('neler yapabilirsin')).text).toContain('park yeri');
  });

  it('sesli zaman ifadeleri', () => {
    const at = (d: string) => whenText(new Date(d).getTime(), NOW);
    expect(at('2026-12-19T20:04:30')).toBe('az önce');
    expect(at('2026-12-19T19:40:00')).toBe('25 dakika önce');
    expect(at('2026-12-19T09:40:00')).toBe('bugün 09:40\'ta');
    expect(at('2026-12-18T18:00:00')).toBe('dün 18:00\'de');
    expect(at('2026-12-18T07:06:00')).toBe('dün 07:06\'da');
    expect(at('2026-12-12T07:06:00')).toBe('12 Aralık\'ta');
  });
});

function fakeBrowser(over: Partial<BrowserSpeech> = {}): BrowserSpeech & { spoken: string[] } {
  const spoken: string[] = [];
  return { canListen: false, canSpeak: true, listen: () => Promise.resolve('tarayıcı'), cancel: () => undefined, speak: (t) => { spoken.push(t); }, spoken, ...over };
}

function fakeNative() {
  const spoken: string[] = [];
  let onResult: ((t: string) => void) | null = null;
  let onError: ((e: string) => void) | null = null;
  const native: NativeSpeech = {
    speak: (t) => { spoken.push(t); },
    listen: vi.fn(),
    onResult: (fn) => { onResult = fn; return () => { onResult = null; }; },
    onError: (fn) => { onError = fn; return () => { onError = null; }; },
  };
  return { native, spoken, result: (t: string) => onResult?.(t), error: (e: string) => onError?.(e), subscribed: () => onResult !== null || onError !== null };
}

describe('asistan sesi: köprü önce, mikrofon varsayılan kapalı', () => {
  it('ayar varsayılan kapalı ve kalıcı', () => {
    const kv = new MemoryStore();
    expect(loadVoicePrefs(kv)).toEqual({ listen: false });
    saveVoicePrefs(kv, { listen: true });
    expect(loadVoicePrefs(kv)).toEqual({ listen: true });
  });

  it('Android köprüsü varsa seslendirme köprüden; yoksa tarayıcıdan', () => {
    const browser = fakeBrowser();
    const n = fakeNative();
    const withBridge = new AssistantVoice({ native: n.native, browser, prefs: () => ({ listen: false }) });
    withBridge.speak('Merhaba');
    expect(n.spoken).toEqual(['Merhaba']);
    expect(browser.spoken).toEqual([]);
    expect(withBridge.speaker).toBe('native');
    const web = new AssistantVoice({ native: null, browser, prefs: () => ({ listen: false }) });
    web.speak('Selam');
    expect(browser.spoken).toEqual(['Selam']);
    expect(new AssistantVoice({ native: null, browser: fakeBrowser({ canSpeak: false }), prefs: () => ({ listen: false }) }).speaker).toBe('none');
  });

  it('ayar kapalıyken dinlemez; açıkken köprünün listen + speech.result olayını kullanır', async () => {
    const n = fakeNative();
    const prefs = { listen: false };
    const v = new AssistantVoice({ native: n.native, browser: fakeBrowser({ canListen: true }), prefs: () => prefs });
    expect(v.canListen).toBe(false);
    await expect(v.listen(() => undefined)).rejects.toThrow('disabled');
    expect(n.native.listen).not.toHaveBeenCalled();
    prefs.listen = true;
    expect(v.canListen).toBe(true);
    const heard: string[] = [];
    const p = v.listen((t) => heard.push(t));
    expect(n.native.listen).toHaveBeenCalledOnce();
    n.result('motor sıcaklığı');
    await expect(p).resolves.toBe('motor sıcaklığı');
    expect(heard).toEqual(['motor sıcaklığı']);
    expect(n.subscribed()).toBe(false);
    const p2 = v.listen(() => undefined);
    n.error('no-match');
    await expect(p2).rejects.toThrow('no-match');
  });

  it('köprü yanıt vermezse zaman aşımı; iptal bekleyeni reddeder', async () => {
    vi.useFakeTimers();
    try {
      const n = fakeNative();
      const v = new AssistantVoice({ native: n.native, browser: fakeBrowser(), prefs: () => ({ listen: true }), timeoutMs: 1000 });
      const p = v.listen(() => undefined);
      const check = expect(p).rejects.toThrow('timeout');
      vi.advanceTimersByTime(1001);
      await check;
      const p2 = v.listen(() => undefined);
      v.cancel();
      await expect(p2).rejects.toThrow('aborted');
      expect(n.subscribed()).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('köprü yoksa tarayıcı tanıyıcısı (ayar açıksa)', async () => {
    const v = new AssistantVoice({ native: null, browser: fakeBrowser({ canListen: true }), prefs: () => ({ listen: true }) });
    await expect(v.listen(() => undefined)).resolves.toBe('tarayıcı');
    expect(new AssistantVoice({ native: null, browser: fakeBrowser({ canListen: false }), prefs: () => ({ listen: true }) }).canListen).toBe(false);
  });
});
