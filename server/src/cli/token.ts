import { DeviceTokens, DEVICE_KINDS, isDeviceKind } from '../auth.js';
import { loadConfig } from '../config.js';
import { openDatabase } from '../db.js';

/**
 * Cihaz jetonu yönetimi:
 *   npm run server:token -- create --name "Juke ünite" --kind headunit
 *   npm run server:token -- list
 *   npm run server:token -- revoke <id>
 */
const USAGE = [
  'Kullanım:',
  '  npm run server:token -- create --name "<ad>" --kind <headunit|phone|shortcut>',
  '  npm run server:token -- list',
  '  npm run server:token -- revoke <id>',
].join('\n');

const out = (s: string): void => { process.stdout.write(`${s}\n`); };
const fail = (s: string): never => {
  process.stderr.write(`${s}\n\n${USAGE}\n`);
  process.exit(2);
};

function flag(args: string[], name: string): string | undefined {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
}

const fmtTime = (t: number | null): string => (t === null ? '-' : new Date(t).toISOString().replace('T', ' ').slice(0, 19));

function run(args: string[]): void {
  const [cmd, ...rest] = args;
  const config = loadConfig();
  const db = openDatabase(config.dbPath);
  const tokens = new DeviceTokens(db);
  try {
    if (cmd === 'create') {
      const name = flag(rest, 'name') ?? fail('--name gerekli');
      const kind = flag(rest, 'kind') ?? fail('--kind gerekli');
      if (!isDeviceKind(kind)) {
        fail(`--kind şunlardan biri olmalı: ${DEVICE_KINDS.join(', ')}`);
        return;
      }
      const { device, token } = tokens.create(name, kind);
      out(`Cihaz oluşturuldu: ${device.id} · ${device.name} · ${device.kind}`);
      out('Jeton (yalnızca BİR KEZ gösterilir, güvenli bir yere kaydet):');
      out(token);
    } else if (cmd === 'list') {
      const list = tokens.list();
      if (list.length === 0) out('Kayıtlı cihaz yok.');
      for (const d of list) {
        const state = d.revokedAt === null ? 'etkin' : `İPTAL (${fmtTime(d.revokedAt)})`;
        out(`${d.id}  ${d.kind.padEnd(8)}  ${d.name}  · oluşturma ${fmtTime(d.createdAt)} · son kullanım ${fmtTime(d.lastUsedAt)} · ${state}`);
      }
    } else if (cmd === 'revoke') {
      const id = rest[0] ?? fail('İptal edilecek cihaz kimliği gerekli');
      out(tokens.revoke(id) ? `İptal edildi: ${id}` : `Bulunamadı ya da zaten iptal: ${id}`);
    } else {
      fail(cmd ? `Bilinmeyen komut: ${cmd}` : 'Komut gerekli');
    }
  } finally {
    db.close();
  }
}

run(process.argv.slice(2));
