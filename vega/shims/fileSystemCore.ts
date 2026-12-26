export type FileInfo = { exists: boolean; size: number };

export interface FileSystemBackend {
  cacheDirectory: string;
  documentDirectory: string;
  download(url: string, destination: string): Promise<FileInfo>;
  info(uri: string): Promise<FileInfo>;
  writeBytes(uri: string, bytes: Uint8Array): Promise<void>;
  readBytes(uri: string): Promise<Uint8Array>;
  remove(uri: string): Promise<void>;
}

function joinPath(parent: string, name: string): string {
  if (!parent) return name;
  return parent.endsWith('/') ? `${parent}${name}` : `${parent}/${name}`;
}

function parentUri(parent: string | FileHandle, name?: string): string {
  if (typeof parent === 'string') return name ? joinPath(parent, name) : parent;
  return name ? joinPath(parent.uri, name) : parent.uri;
}

/**
 * Expo File System 58 `File` / `Paths` surface used by logo download and
 * upload, backed by the Vega port's Expo 15 directory API.
 */
export class FileHandle {
  readonly uri: string;
  exists = false;
  size = 0;

  constructor(
    private readonly backend: FileSystemBackend,
    parent: string | FileHandle,
    name?: string,
  ) {
    this.uri = parentUri(parent, name);
  }

  create(_options?: { overwrite?: boolean }): void {
    this.exists = true;
  }

  async write(bytes: Uint8Array): Promise<void> {
    await this.backend.writeBytes(this.uri, bytes);
    this.exists = true;
    this.size = bytes.byteLength;
  }

  async bytes(): Promise<Uint8Array> {
    const bytes = await this.backend.readBytes(this.uri);
    this.exists = true;
    this.size = bytes.byteLength;
    return bytes;
  }

  delete(): void {
    this.exists = false;
    this.size = 0;
    void this.backend.remove(this.uri).catch(() => undefined);
  }

  async refresh(): Promise<void> {
    const info = await this.backend.info(this.uri);
    this.exists = info.exists;
    this.size = info.size;
  }
}

export function createFileSystem(backend: FileSystemBackend) {
  class File extends FileHandle {
    constructor(parent: string | FileHandle, name?: string) {
      super(backend, parent, name);
    }

    static async downloadFileAsync(
      url: string,
      destination: File,
      _options?: { idempotent?: boolean },
    ): Promise<File> {
      const info = await backend.download(url, destination.uri);
      destination.exists = info.exists;
      destination.size = info.size;
      return destination;
    }
  }

  return {
    File,
    Paths: { cache: backend.cacheDirectory, document: backend.documentDirectory },
  };
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

export function base64ToBytes(value: string): Uint8Array {
  const clean = value.replace(/[^A-Za-z0-9+/=]/g, '');
  const padding = clean.endsWith('==') ? 2 : clean.endsWith('=') ? 1 : 0;
  const out = new Uint8Array(Math.max(0, (clean.length * 3) / 4 - padding));
  let offset = 0;
  for (let index = 0; index < clean.length; index += 4) {
    const a = B64.indexOf(clean[index] ?? 'A');
    const b = B64.indexOf(clean[index + 1] ?? 'A');
    const c = clean[index + 2] === '=' ? 0 : B64.indexOf(clean[index + 2] ?? 'A');
    const d = clean[index + 3] === '=' ? 0 : B64.indexOf(clean[index + 3] ?? 'A');
    const triple = (a << 18) | (b << 12) | (c << 6) | d;
    if (offset < out.length) out[offset++] = (triple >> 16) & 255;
    if (offset < out.length) out[offset++] = (triple >> 8) & 255;
    if (offset < out.length) out[offset++] = triple & 255;
  }
  return out;
}

export function bytesToBase64(bytes: Uint8Array): string {
  let out = '';
  for (let index = 0; index < bytes.length; index += 3) {
    const a = bytes[index] ?? 0;
    const b = bytes[index + 1];
    const c = bytes[index + 2];
    const triple = (a << 16) | ((b ?? 0) << 8) | (c ?? 0);
    out += B64[(triple >> 18) & 63];
    out += B64[(triple >> 12) & 63];
    out += b === undefined ? '=' : B64[(triple >> 6) & 63];
    out += c === undefined ? '=' : B64[triple & 63];
  }
  return out;
}
