import { afterEach, describe, expect, it, vi } from 'vitest';
import { AndroidBridge, detectAndroid, type BridgeHost, type KabinAndroidApi } from '../src/platform/AndroidBridge';
import { AndroidObdSource } from '../src/platform/AndroidObdSource';
import { NATIVE_EVENT, parseNativeEvent } from '../src/platform/nativeEvents';
import { emptySensors } from '../src/core/types';

/** Kotlin kabuğunun yerine geçen sahte KabinAndroid nesnesi. */
function fakeApi(over: Partial<KabinAndroidApi> = {}): KabinAndroidApi & { calls: string[] } {
  const calls: string[] = [];
  const api: KabinAndroidApi = {
    bridgeVersion: () => '1',
    listApps: () => JSON.stringify([{ id: 'com.spotify.music', label: 'Spotify', system: false, color: '#2E8B57', glyph: 'SP' }, { bogus: 1 }, { id: 'x', label: 'Radyo' }]),
    launchApp: (pkg) => { calls.push(`launch:${pkg}`); return true; },
    navTargets: () => JSON.stringify([{ id: 'ru.yandex.yandexnavi', label: 'Yandex' }]),
    navigate: (d, p) => { calls.push(`nav:${d}|${p}`); return true; },
    mediaState: () => JSON.stringify({ title: 'Şarkı', artist: 'Sanatçı', source: 'Spotify', playing: true, positionS: 10, durationS: 200 }),
    mediaCommand: (c) => { calls.push(`media:${c}`); },
    isOnline: () => true,
    lastLocation: () => JSON.stringify({ lat: 41.0, lon: 29.0, accuracyM: 8, at: 1000 }),
    obdStart: () => { calls.push('obdStart'); },
    obdStop: () => { calls.push('obdStop'); },
    obdStatus: () => JSON.stringify({ state: 'connecting', origin: 'real' }),
    obdSupported: () => JSON.stringify(['speedKmh', 'rpm', 'coolantC', 'notASensor']),
    obdReadDtcs: () => { calls.push('obdReadDtcs'); },
    speak: () => undefined,
    listen: () => undefined,
    ...over,
  };
  return Object.assign(api, { calls });
}

function host(api?: unknown): BridgeHost & EventTarget {
  return Object.assign(new EventTarget(), { KabinAndroid: api });
}

const fire = (h: EventTarget, detail: unknown) => h.dispatchEvent(new CustomEvent(NATIVE_EVENT, { detail }));
const sample = (origin: string, t = 1000) => ({ ...emptySensors(), t, origin, speedKmh: 50, rpm: 1800 });

describe('köprü algılama', () => {
  it('yalnızca sürüm 1 kabul edilir', () => {
    expect(detectAndroid(host(fakeApi()))).not.toBeNull();
    expect(detectAndroid(host(fakeApi({ bridgeVersion: () => '2' })))).toBeNull();
    expect(detectAndroid(host(undefined))).toBeNull();
    expect(detectAndroid(host({ foo: 1 }))).toBeNull();
    expect(detectAndroid(host(fakeApi({ bridgeVersion: () => { throw new Error('x'); } })))).toBeNull();
  });
});

describe('AndroidBridge', () => {
  it('PlatformBridge yöntemleri JSON çözer ve bozuk girdileri ayıklar', async () => {
    const api = fakeApi();
    const b = new AndroidBridge(api, host(api));
    const apps = await b.listApps();
    expect(apps.map((a) => a.id)).toEqual(['com.spotify.music', 'x']);
    expect(apps[1]).toMatchObject({ system: false, glyph: 'RA' });
    expect(await b.navTargets()).toEqual([{ id: 'ru.yandex.yandexnavi', label: 'Yandex' }]);
    expect(await b.navigate('Kadıköy')).toBe(true);
    expect(api.calls).toContain('nav:Kadıköy|');
    expect(b.media()?.title).toBe('Şarkı');
    expect(b.lastLocation()).toEqual({ lat: 41, lon: 29, accuracyM: 8, at: 1000 });
    expect(b.obdSupported()).toEqual(['speedKmh', 'rpm', 'coolantC']);
  });

  it('bozuk JSON ve istisnalarda çökmez, güvenli varsayılan döner', async () => {
    const api = fakeApi({
      listApps: () => '{bozuk', mediaState: () => 'null', lastLocation: () => { throw new Error('izin yok'); },
      obdSupported: () => '"metin"', launchApp: () => { throw new Error('x'); },
    });
    const b = new AndroidBridge(api, host(api));
    expect(await b.listApps()).toEqual([]);
    expect(b.media()).toBeNull();
    expect(b.lastLocation()).toBeNull();
    expect(b.obdSupported()).toEqual([]);
    expect(await b.launchApp('a')).toBe(false);
  });

  it('kabin:native olaylarını tipli dağıtır; geçersizleri sayar', () => {
    const h = host();
    const b = new AndroidBridge(fakeApi(), h);
    const ign: boolean[] = [], night: boolean[] = [], media: Array<string | null> = [];
    b.on('ignition', (p) => ign.push(p.on));
    b.on('night', (p) => night.push(p.on));
    b.onMedia((m) => media.push(m?.title ?? null));
    fire(h, { type: 'ignition', payload: { on: false } });
    fire(h, JSON.stringify({ type: 'night', payload: { on: true } })); // dize olarak da kabul
    fire(h, { type: 'media.state', payload: null });
    fire(h, { type: 'network', payload: { online: false } });
    fire(h, { type: 'ignition', payload: { on: 'evet' } });
    fire(h, { type: 'bilinmeyen', payload: {} });
    fire(h, '{bozuk json');
    fire(h, null);
    expect(ign).toEqual([false]);
    expect(night).toEqual([true]);
    expect(media).toEqual([null]);
    expect(b.media()).toBeNull();
    expect(b.online()).toBe(false);
    expect(b.rejectedEvents).toBe(4);
    b.dispose();
    fire(h, { type: 'ignition', payload: { on: true } });
    expect(ign).toEqual([false]);
  });

  it('örnek ayrıştırma: eksik sensör null, sayı olmayan değer null', () => {
    const ev = parseNativeEvent({ type: 'obd.sample', payload: { t: 5, origin: 'real', speedKmh: 40, rpm: 'çok' } });
    expect(ev?.type).toBe('obd.sample');
    if (ev?.type === 'obd.sample') { expect(ev.payload.speedKmh).toBe(40); expect(ev.payload.rpm).toBeNull(); expect(ev.payload.mafGs).toBeNull(); }
    expect(parseNativeEvent({ type: 'obd.sample', payload: { t: 5, origin: 'uzay' } })).toBeNull();
    expect(parseNativeEvent({ type: 'obd.status', payload: { state: 'uçuyor', origin: 'real' } })).toBeNull();
  });
});

describe('AndroidObdSource', () => {
  afterEach(() => { vi.useRealTimers(); });

  it('yalnızca origin real örnekleri geçirir; sim örneği reddedilir', () => {
    const h = host();
    const src = new AndroidObdSource(new AndroidBridge(fakeApi(), h));
    expect(src.origin).toBe('real');
    expect(src.status()).toEqual({ state: 'connecting', origin: 'real' });
    const got: number[] = [];
    src.onSample((s) => got.push(s.t));
    fire(h, { type: 'obd.sample', payload: sample('real', 1) });
    fire(h, { type: 'obd.sample', payload: sample('sim', 2) });
    fire(h, { type: 'obd.sample', payload: sample('real', 3) });
    expect(got).toEqual([1, 3]);
    expect(src.rejected).toBe(1);
  });

  it('durum olayı: real olmayan reddedilir', () => {
    const h = host();
    const src = new AndroidObdSource(new AndroidBridge(fakeApi(), h));
    const st: string[] = [];
    src.onStatus((s) => st.push(s.state));
    fire(h, { type: 'obd.status', payload: { state: 'connected', origin: 'sim' } });
    fire(h, { type: 'obd.status', payload: { state: 'connected', origin: 'real', detail: 'vLinker' } });
    expect(st).toEqual(['connected']);
    expect(src.status().detail).toBe('vLinker');
  });

  it('start/stop yerel servisi sürer; arıza kodları olayla gelir', async () => {
    const api = fakeApi();
    const h = host();
    const src = new AndroidObdSource(new AndroidBridge(api, h));
    src.start(); src.stop();
    const p = src.readDtcs();
    expect(api.calls).toEqual(['obdStart', 'obdStop', 'obdReadDtcs']);
    fire(h, { type: 'obd.dtcs', payload: { stored: ['P0217'], pending: [] } });
    await expect(p).resolves.toEqual({ stored: ['P0217'], pending: [] });
  });

  it('arıza kodu yanıtı gelmezse zaman aşımında bilinen son liste döner', async () => {
    vi.useFakeTimers();
    const h = host();
    const src = new AndroidObdSource(new AndroidBridge(fakeApi(), h), { dtcTimeoutMs: 1000 });
    fire(h, { type: 'obd.dtcs', payload: { stored: ['P0100'], pending: ['P0200'] } });
    const p = src.readDtcs();
    vi.advanceTimersByTime(1000);
    await expect(p).resolves.toEqual({ stored: ['P0100'], pending: ['P0200'] });
  });
});
