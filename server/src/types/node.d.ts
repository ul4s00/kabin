/**
 * Node.js yerleşik modülleri için EL YAZIMI, en küçük tip tanımları.
 *
 * Neden: Projede `@types/node` yok ve kural gereği yeni npm paketi eklenmiyor.
 * Burada yalnızca sunucunun ve testlerin gerçekten kullandığı API'ler, Node 22
 * belgelerindeki imzalarla tanımlıdır. Yeni bir Node API'si gerekirse önce
 * buraya (belgeye uygun biçimde) eklenir. `@types/node` ileride eklenirse bu
 * dosya silinebilir.
 */

declare class Buffer extends Uint8Array {
  static from(data: string, encoding?: BufferEncoding): Buffer;
  static from(data: ArrayBuffer | Uint8Array | readonly number[]): Buffer;
  static concat(list: readonly Uint8Array[], totalLength?: number): Buffer;
  static byteLength(data: string | Uint8Array, encoding?: BufferEncoding): number;
  static isBuffer(value: unknown): value is Buffer;
  toString(encoding?: BufferEncoding, start?: number, end?: number): string;
}
type BufferEncoding = 'utf8' | 'utf-8' | 'hex' | 'base64' | 'base64url' | 'latin1' | 'ascii';

declare namespace NodeJS {
  interface WritableLike {
    write(chunk: string): boolean;
  }
  interface Process {
    env: Record<string, string | undefined>;
    argv: string[];
    exitCode: number | undefined;
    pid: number;
    stdout: WritableLike;
    stderr: WritableLike;
    cwd(): string;
    exit(code?: number): never;
    on(event: 'SIGINT' | 'SIGTERM', listener: () => void): Process;
    emitWarning(warning: string): void;
  }
}
declare const process: NodeJS.Process;

declare module 'node:events' {
  export class EventEmitter {
    on(event: string, listener: (...args: never[]) => void): this;
    once(event: string, listener: (...args: never[]) => void): this;
    off(event: string, listener: (...args: never[]) => void): this;
  }
}

declare module 'node:http' {
  import type { EventEmitter } from 'node:events';

  export type IncomingHttpHeaders = Record<string, string | string[] | undefined>;
  export type OutgoingHeaderValue = number | string | readonly string[];

  export interface Socket {
    remoteAddress?: string;
    destroy(): void;
  }

  export interface IncomingMessage extends EventEmitter, AsyncIterable<Buffer> {
    method?: string;
    url?: string;
    headers: IncomingHttpHeaders;
    statusCode?: number;
    socket: Socket;
    destroy(error?: Error): this;
    resume(): this;
    setEncoding(encoding: BufferEncoding): this;
  }

  export interface ServerResponse extends EventEmitter {
    statusCode: number;
    readonly headersSent: boolean;
    readonly writableEnded: boolean;
    setHeader(name: string, value: OutgoingHeaderValue): this;
    getHeader(name: string): OutgoingHeaderValue | undefined;
    removeHeader(name: string): void;
    writeHead(statusCode: number, headers?: Record<string, OutgoingHeaderValue>): this;
    write(chunk: string | Uint8Array): boolean;
    end(chunk?: string | Uint8Array, cb?: () => void): this;
  }

  export interface AddressInfo { address: string; family: string; port: number }

  export interface Server extends EventEmitter {
    listen(port: number, host: string, callback?: () => void): this;
    close(callback?: (err?: Error) => void): this;
    closeAllConnections(): void;
    address(): AddressInfo | string | null;
    requestTimeout: number;
    headersTimeout: number;
    keepAliveTimeout: number;
  }

  export type RequestListener = (req: IncomingMessage, res: ServerResponse) => void;
  export function createServer(listener: RequestListener): Server;

  export interface RequestOptions {
    host?: string;
    port?: number;
    path?: string;
    method?: string;
    headers?: Record<string, string>;
  }
  export interface ClientRequest extends EventEmitter {
    write(chunk: string | Uint8Array): boolean;
    end(chunk?: string | Uint8Array): this;
  }
  export function request(options: RequestOptions, callback?: (res: IncomingMessage) => void): ClientRequest;
}

declare module 'node:sqlite' {
  export type SQLInputValue = null | number | bigint | string | Uint8Array;
  export type SQLOutputValue = null | number | bigint | string | Uint8Array;
  export interface StatementResultingChanges { changes: number | bigint; lastInsertRowid: number | bigint }
  export class StatementSync {
    run(...params: SQLInputValue[]): StatementResultingChanges;
    get(...params: SQLInputValue[]): Record<string, SQLOutputValue> | undefined;
    all(...params: SQLInputValue[]): Record<string, SQLOutputValue>[];
  }
  export interface DatabaseSyncOptions { open?: boolean; readOnly?: boolean; enableForeignKeyConstraints?: boolean }
  export class DatabaseSync {
    constructor(path: string, options?: DatabaseSyncOptions);
    exec(sql: string): void;
    prepare(sql: string): StatementSync;
    close(): void;
  }
}

declare module 'node:crypto' {
  export interface Hash {
    update(data: string | Uint8Array): Hash;
    digest(encoding: 'hex' | 'base64' | 'base64url'): string;
    digest(): Buffer;
  }
  export function createHash(algorithm: 'sha256'): Hash;
  export function randomBytes(size: number): Buffer;
  export function randomUUID(): string;
  export function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean;
}

declare module 'node:fs' {
  import type { EventEmitter } from 'node:events';
  import type { ServerResponse } from 'node:http';

  export interface Stats {
    size: number;
    mtimeMs: number;
    mtime: Date;
    isFile(): boolean;
    isDirectory(): boolean;
  }
  export interface ReadStream extends EventEmitter {
    pipe(destination: ServerResponse): ServerResponse;
    destroy(): void;
  }
  export function existsSync(path: string): boolean;
  export function statSync(path: string): Stats;
  export function mkdirSync(path: string, options?: { recursive?: boolean; mode?: number }): string | undefined;
  export function readFileSync(path: string): Buffer;
  export function readFileSync(path: string, encoding: BufferEncoding): string;
  export function writeFileSync(path: string, data: string | Uint8Array, options?: { mode?: number }): void;
  export function readdirSync(path: string): string[];
  export function realpathSync(path: string): string;
  export function rmSync(path: string, options?: { recursive?: boolean; force?: boolean }): void;
  export function unlinkSync(path: string): void;
  export function mkdtempSync(prefix: string): string;
  export function symlinkSync(target: string, path: string): void;
  export function createReadStream(path: string): ReadStream;
}

declare module 'node:path' {
  export const sep: string;
  export function join(...paths: string[]): string;
  export function resolve(...paths: string[]): string;
  export function relative(from: string, to: string): string;
  export function dirname(path: string): string;
  export function basename(path: string, suffix?: string): string;
  export function extname(path: string): string;
  export function isAbsolute(path: string): boolean;
}

declare module 'node:url' {
  export function fileURLToPath(url: string | URL): string;
}

declare module 'node:os' {
  export function tmpdir(): string;
}
