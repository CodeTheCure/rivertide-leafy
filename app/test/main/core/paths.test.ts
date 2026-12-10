import { mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createPaths, ensureDirectories, normalizePlatform, type PathSource } from '../../../src/main/paths';

const USER_DATA = '/Users/me/Library/Application Support/Leafy';

const source = (isPackaged: boolean): PathSource => ({
  getPath: (name) => ({ userData: USER_DATA, logs: '/Users/me/Library/Logs/Leafy', documents: '/Users/me/Documents' })[name],
  getAppPath: () => '/repo/app',
  isPackaged,
});

describe('paths', () => {
  it('keeps personal data in subfolders of userData and exports in Documents', () => {
    const paths = createPaths(source(true), '/Applications/Leafy.app/Contents/Resources');
    expect(paths).toEqual({
      userData: USER_DATA,
      data: join(USER_DATA, 'data'),
      documents: join(USER_DATA, 'documents'),
      media: join(USER_DATA, 'media'),
      logs: '/Users/me/Library/Logs/Leafy',
      exports: '/Users/me/Documents',
      resources: '/Applications/Leafy.app/Contents/Resources',
    });
    expect(Object.isFrozen(paths)).toBe(true);
  });

  it('uses the app folder for resources in development', () => {
    expect(createPaths(source(false), '/electron/resources').resources).toBe('/repo/app');
  });

  it('creates owner-only folders', async () => {
    const root = mkdtempSync(join(tmpdir(), 'leafy-paths-'));
    const paths = createPaths({ getPath: (name) => join(root, name), getAppPath: () => root, isPackaged: false }, root);
    await ensureDirectories(paths);
    if (process.platform !== 'win32') {
      expect(statSync(paths.data).mode & 0o777).toBe(0o700);
    }
    expect(statSync(paths.data).isDirectory()).toBe(true);
    expect(statSync(paths.media).isDirectory()).toBe(true);
    rmSync(root, { recursive: true, force: true });
  });

  it('normalises platforms', () => {
    expect(normalizePlatform('darwin')).toBe('darwin');
    expect(normalizePlatform('win32')).toBe('win32');
    expect(normalizePlatform('freebsd')).toBe('linux');
  });
});
