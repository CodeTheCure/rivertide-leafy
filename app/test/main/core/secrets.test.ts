import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  createSecretsService, ENCRYPTION_UNAVAILABLE_MESSAGE, parseSecretsFile, SECRET_IDS, type SafeStorageLike,
} from '../../../src/main/secrets';
import { FAKE_PATHS, fakeContext, memoryLogger, memoryStore } from './fakes';

vi.mock('electron', () => ({ safeStorage: {} }));

/** Reversible fake "encryption" so tests can prove plain text never reaches the store. */
function fakeSafeStorage(available = true, backend = 'keychain'): SafeStorageLike {
  return {
    isEncryptionAvailable: vi.fn(() => available),
    encryptString: vi.fn((plain: string) => Buffer.from(`enc:${[...plain].reverse().join('')}`)),
    decryptString: vi.fn((buffer: Buffer) => {
      const text = buffer.toString();
      if (!text.startsWith('enc:')) throw new Error('bad ciphertext');
      return [...text.slice(4)].reverse().join('');
    }),
    getSelectedStorageBackend: vi.fn(() => backend),
  };
}

function setup(options: { available?: boolean; platform?: 'darwin' | 'linux'; backend?: string; initial?: Record<string, string>; dataDir?: string } = {}) {
  const store = memoryStore<Record<string, string>>(options.initial ?? {});
  const logger = memoryLogger();
  const paths = options.dataDir ? { ...FAKE_PATHS, data: options.dataDir } : FAKE_PATHS;
  const ctx = fakeContext({ openStore: (() => store) as never, logger, platform: options.platform ?? 'darwin', paths });
  const safe = fakeSafeStorage(options.available ?? true, options.backend);
  return { ctx, store, logger, safe, service: createSecretsService(ctx, safe) };
}

function withTempDir(fn: (dir: string) => void): void {
  const dir = mkdtempSync(join(tmpdir(), 'leafy-secrets-'));
  try {
    fn(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe('secrets service', () => {
  it('stores keys encrypted as base64 and decrypts them back', () => {
    const { store, service } = setup();
    const status = service.set('anthropic', '  sk-ant-secret-value  ');

    const saved = store.read().anthropic ?? '';
    expect(saved).not.toContain('sk-ant');
    expect(Buffer.from(saved, 'base64').toString()).toMatch(/^enc:/);
    expect(service.get('anthropic')).toBe('sk-ant-secret-value');
    expect(status.anthropic).toEqual({ set: true });
    expect(status.groq).toEqual({ set: false });
  });

  it('refuses to store anything when OS encryption is unavailable', () => {
    const { store, service } = setup({ available: false });

    expect(() => service.set('groq', 'gsk_123')).toThrow(ENCRYPTION_UNAVAILABLE_MESSAGE);
    expect(store.writes).toEqual([]);
    expect(service.isEncryptionAvailable()).toBe(false);
  });

  it('treats the Linux plain-text backend as unavailable', () => {
    const { service } = setup({ platform: 'linux', backend: 'basic_text' });

    expect(service.isEncryptionAvailable()).toBe(false);
    expect(() => service.set('openai', 'sk-abc')).toThrow(ENCRYPTION_UNAVAILABLE_MESSAGE);
  });

  it('clear removes only that key', () => {
    const { store, service } = setup();
    service.set('anthropic', 'a-key');
    service.set('groq', 'g-key');

    const status = service.clear('anthropic');

    expect(Object.keys(store.read())).toEqual(['groq']);
    expect(status.anthropic.set).toBe(false);
    expect(service.get('groq')).toBe('g-key');
  });

  it('returns null (and logs without the value) when a saved key cannot be decrypted', () => {
    const { service, logger } = setup({ initial: { openai: Buffer.from('garbage').toString('base64') } });

    const value = service.get('openai');

    expect(value).toBeNull();
    expect(logger.entries.some((e) => e.message.includes('decrypt'))).toBe(true);
    expect(JSON.stringify(logger.entries)).not.toContain('garbage');
  });

  it('never logs key values', () => {
    const { service, logger } = setup();
    service.set('custom', 'super-secret-value-123');
    expect(JSON.stringify(logger.entries)).not.toContain('super-secret-value-123');
  });

  it('rejects empty keys', () => {
    const { service } = setup();
    expect(() => service.set('anthropic', '   ')).toThrow(/empty/);
  });

  it('parseSecretsFile drops unknown ids and non-string values', () => {
    expect(parseSecretsFile({ anthropic: 'abc', nope: 'x', groq: 5 })).toEqual({ anthropic: 'abc' });
    expect(() => parseSecretsFile(['not', 'an', 'object'])).toThrow();
    expect(SECRET_IDS).toContain('stt-custom');
  });

  it('encrypts with the local AES-256-GCM store and lets a fresh service instance read it', () => {
    withTempDir((dataDir) => {
      const { ctx, store, service } = setup({ platform: 'linux', available: true, backend: 'basic_text', dataDir });
      ctx.settings.update({ privacy: { localEncryptedSecrets: true } });

      expect(service.isEncryptionAvailable()).toBe(true);
      service.set('groq', 'gsk-linux-secret');
      expect(store.read().groq).toMatch(/^local:v1:/);
      expect(store.read().groq).not.toContain('gsk-linux-secret');
      expect(service.get('groq')).toBe('gsk-linux-secret');

      const secondCtx = fakeContext({
        openStore: (() => store) as never,
        logger: memoryLogger(),
        platform: 'linux',
        paths: { ...FAKE_PATHS, data: dataDir },
      });
      secondCtx.settings.update({ privacy: { localEncryptedSecrets: true } });
      const secondService = createSecretsService(secondCtx, fakeSafeStorage(true, 'basic_text'));
      expect(secondService.get('groq')).toBe('gsk-linux-secret');
    });
  });

  it('never creates secrets.key during get() and respects localEncryptedSecrets being disabled', () => {
    withTempDir((dataDir) => {
      const { ctx, service } = setup({
        platform: 'linux',
        available: true,
        backend: 'keychain',
        initial: { groq: 'local:v1:AAAA' },
        dataDir,
      });

      expect(service.get('groq')).toBeNull();
      expect(existsSync(join(dataDir, 'secrets.key'))).toBe(false);

      ctx.settings.update({ privacy: { localEncryptedSecrets: true } });
      expect(service.get('groq')).toBeNull();
      expect(existsSync(join(dataDir, 'secrets.key'))).toBe(false);
    });
  });

  it('refuses to overwrite a corrupt secrets.key file', () => {
    withTempDir((dataDir) => {
      const keyPath = join(dataDir, 'secrets.key');
      writeFileSync(keyPath, Buffer.from('corrupt'));
      const { ctx, service } = setup({
        platform: 'linux',
        available: false,
        initial: { groq: 'local:v1:AAAA' },
        dataDir,
      });
      ctx.settings.update({ privacy: { localEncryptedSecrets: true } });

      expect(() => service.set('groq', 'gsk-new')).toThrow(/corrupt/);
      expect(service.get('groq')).toBeNull();
      expect(readFileSync(keyPath).toString()).toBe('corrupt');
    });
  });
});
