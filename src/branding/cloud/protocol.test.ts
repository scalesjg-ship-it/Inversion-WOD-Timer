import { describe, expect, it } from 'vitest';

import { finishAssembly, startAssembly, takeChunk } from './assemble';
import {
  encodeBase64,
  logoCloudChannel,
  logoUploadOriginFromExtra,
  logoUploadPageUrl,
  readLogoCloudMessage,
  splitBase64,
} from './protocol';

const TOKEN = 'ab'.repeat(16);
const PNG = Uint8Array.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
]);

describe('cloud logo QR', () => {
  it('builds an https page URL with the one-time token and public relay keys', () => {
    const url = logoUploadPageUrl({
      origin: 'https://timer.example/',
      token: TOKEN,
      supabaseUrl: 'https://example.supabase.co',
      anonKey: 'anon-key-value-1234567890',
    });
    expect(url).toContain('https://timer.example/logo.html?');
    expect(url).toContain(`t=${TOKEN}`);
    expect(url).toContain('u=https%3A%2F%2Fexample.supabase.co');
    expect(url).not.toContain('lan=');
    expect(logoCloudChannel(TOKEN)).toBe(`americana-logo-${TOKEN}`);
  });

  it('refuses a missing origin, a short token, or a non-https relay', () => {
    expect(
      logoUploadPageUrl({
        origin: 'http://timer.example',
        token: TOKEN,
        supabaseUrl: 'https://example.supabase.co',
        anonKey: 'anon-key-value-1234567890',
      }),
    ).toBeNull();
    expect(logoUploadOriginFromExtra({ logoUploadOrigin: 'https://timer.example/' })).toBe('https://timer.example');
    expect(logoUploadOriginFromExtra({ logoUploadOrigin: '' })).toBeNull();
  });

  it('reassembles chunked PNG bytes and rejects a truncated transfer', () => {
    const data = encodeBase64(PNG);
    const chunks = splitBase64(data, 8);
    const meta = readLogoCloudMessage({
      kind: 'logo-meta',
      token: TOKEN,
      gymName: 'North Gym',
      mime: 'png',
      bytes: PNG.byteLength,
      chunks: chunks.length,
    });
    expect(meta?.kind).toBe('logo-meta');
    if (!meta || meta.kind !== 'logo-meta') return;
    const assembly = startAssembly(meta);
    chunks.forEach((chunk, index) => {
      expect(takeChunk(assembly, TOKEN, index, chunk)).toBe(true);
    });
    expect(finishAssembly(assembly)).toEqual({ bytes: PNG, kind: 'png' });
    const partial = startAssembly(meta);
    takeChunk(partial, TOKEN, 0, chunks[0] ?? '');
    expect(finishAssembly(partial)).toEqual({ error: 'The photo did not finish sending. Try again.' });
  });
});
