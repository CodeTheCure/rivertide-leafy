import { describe, expect, it } from 'vitest';
import {
  CACHE_KEY,
  detectPlatform,
  formatSize,
  parseRelease,
  pickAsset,
  readCachedRelease,
  targetsFor,
  writeCachedRelease,
  type Platform,
  type Release,
} from '@/lib/leafyDownloads';

/** The asset list GitHub reports for Leafy v2.0.6 (built by .github/workflows/release.yml). */
const V206_ASSETS = [
  'latest-linux.yml',
  'latest-mac.yml',
  'latest.yml',
  'Leafy-2.0.6-mac-universal.dmg',
  'Leafy-2.0.6-mac-universal.dmg.blockmap',
  'Leafy-2.0.6-mac-universal.zip',
  'Leafy-2.0.6-mac-universal.zip.blockmap',
  'Leafy-2.0.6-win-x64.exe',
  'Leafy-2.0.6-win-x64.exe.blockmap',
  'Leafy-2.0.6.AppImage',
  'leafy_2.0.6_amd64.deb',
  'builder-debug.yml',
];

function release(assets: readonly string[]): Release {
  const parsed = parseRelease({
    tag_name: 'v2.0.6',
    html_url: 'https://github.com/CodeTheCure/rivertide-leafy/releases/tag/v2.0.6',
    assets: assets.map((name) => ({
      name,
      state: 'uploaded',
      size: 184_000_000,
      browser_download_url: `https://github.com/CodeTheCure/rivertide-leafy/releases/download/v2.0.6/${name}`,
    })),
  });
  if (!parsed) throw new Error('fixture did not parse');
  return parsed;
}

function memoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (key: string) => map.get(key) ?? null,
    key: (index: number) => [...map.keys()][index] ?? null,
    removeItem: (key: string) => void map.delete(key),
    setItem: (key: string, value: string) => void map.set(key, value),
  };
}

describe('detectPlatform', () => {
  it('reads a Windows visitor', () => {
    const platform = detectPlatform({
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131',
      platform: 'Win32',
      userAgentData: { platform: 'Windows', architecture: 'x86' },
    });
    expect(platform.os).toBe('windows');
    expect(platform.arch).toBe('x64');
    expect(platform.mobile).toBe(false);
  });

  it('reads a Linux visitor', () => {
    const platform = detectPlatform({
      userAgent: 'Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0',
      platform: 'Linux x86_64',
    });
    expect(platform.os).toBe('linux');
    expect(platform.arch).toBe('x64');
  });

  it('reads an Apple silicon Mac from Chromium high-entropy architecture', () => {
    const platform = detectPlatform({
      userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/131',
      platform: 'MacIntel',
      userAgentData: { platform: 'macOS', architecture: 'arm' },
    });
    expect(platform.os).toBe('mac');
    expect(platform.arch).toBe('arm64');
  });

  it('reads an Intel Mac from Safari’s WebGL renderer', () => {
    const platform = detectPlatform({
      userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Version/18 Safari/605.1.15',
      platform: 'MacIntel',
      webglRenderer: 'ANGLE (Apple, ANGLE Metal Renderer: Intel(R) Iris(TM) Plus Graphics, Unspecified Version)',
    });
    expect(platform.os).toBe('mac');
    expect(platform.arch).toBe('x64');
  });

  it('leaves the chip unknown rather than guessing Intel from "MacIntel"', () => {
    const platform = detectPlatform({
      userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Version/18 Safari/605.1.15',
      platform: 'MacIntel',
    });
    expect(platform.os).toBe('mac');
    expect(platform.arch).toBeNull();
  });

  it('treats an iPad reporting a Mac user agent as mobile', () => {
    const platform = detectPlatform({
      userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Version/18 Mobile Safari/605.1.15',
      platform: 'MacIntel',
      maxTouchPoints: 5,
    });
    expect(platform.mobile).toBe(true);
    expect(platform.os).toBeNull();
  });

  it('treats Android as mobile and ChromeOS as unsupported', () => {
    expect(detectPlatform({ userAgent: 'Mozilla/5.0 (Linux; Android 15) Chrome/131' }).mobile).toBe(true);
    expect(detectPlatform({ userAgent: 'Mozilla/5.0 (X11; CrOS x86_64 14541.0.0)', platform: 'Linux x86_64' }).os).toBeNull();
  });

  it('reports unknown for an empty browser', () => {
    expect(detectPlatform({}).os).toBeNull();
    expect(detectPlatform(null).reason).toBe('unknown');
  });
});

describe('targetsFor', () => {
  it('points each detected platform at the right build', () => {
    expect(targetsFor({ os: 'windows', arch: 'x64' } as Platform)).toEqual(['windows-x64']);
    expect(targetsFor({ os: 'linux', arch: 'x64' } as Platform)).toEqual(['linux-appimage', 'linux-deb']);
    expect(targetsFor({ os: 'mac', arch: 'arm64' } as Platform)).toEqual(['mac-universal']);
  });

  it('still uses the one universal DMG when the Mac chip is unknown', () => {
    expect(targetsFor({ os: 'mac', arch: null } as Platform)).toEqual(['mac-universal']);
    expect(targetsFor({ os: null, arch: null } as Platform)).toEqual([]);
  });
});

describe('release assets', () => {
  const parsed = release(V206_ASSETS);

  it('parses the real asset list', () => {
    expect(parsed.tag).toBe('v2.0.6');
    expect(parsed.assets).toHaveLength(V206_ASSETS.length);
  });

  it('matches every OS to the file electron-builder uploaded, never a blockmap or metadata file', () => {
    expect(pickAsset(parsed, 'mac-universal')?.name).toBe('Leafy-2.0.6-mac-universal.dmg');
    expect(pickAsset(parsed, 'windows-x64')?.name).toBe('Leafy-2.0.6-win-x64.exe');
    expect(pickAsset(parsed, 'linux-appimage')?.name).toBe('Leafy-2.0.6.AppImage');
    expect(pickAsset(parsed, 'linux-deb')?.name).toBe('leafy_2.0.6_amd64.deb');
  });

  it('builds the download URL from the release the API returned, not a hardcoded tag', () => {
    expect(pickAsset(parsed, 'windows-x64')?.url).toBe(
      'https://github.com/CodeTheCure/rivertide-leafy/releases/download/v2.0.6/Leafy-2.0.6-win-x64.exe'
    );
  });

  it('returns null when a release does not carry that build', () => {
    const partial = release(['Leafy-2.0.6-mac-universal.dmg', 'latest-mac.yml']);
    expect(pickAsset(partial, 'windows-x64')).toBeNull();
    expect(pickAsset(partial, 'mac-universal')?.name).toBe('Leafy-2.0.6-mac-universal.dmg');
  });

  it('rejects malformed API payloads and unfinished uploads', () => {
    expect(parseRelease(null)).toBeNull();
    expect(parseRelease({ tag_name: 'v1' })).toBeNull();
    expect(parseRelease({ tag_name: 'v1', assets: [] })).toBeNull();
    expect(
      parseRelease({
        tag_name: 'v9.9.9',
        assets: [{ name: 'Leafy-9.9.9.dmg', state: 'new', browser_download_url: 'https://example.test/x.dmg' }],
      })
    ).toBeNull();
  });

  it('formats the size for the cards', () => {
    expect(formatSize(184_000_000)).toBe('175 MB');
    expect(formatSize(1_500_000_000)).toBe('1.4 GB');
    expect(formatSize(null)).toBe('');
    expect(formatSize(Number.NaN)).toBe('');
  });
});

describe('session cache', () => {
  const parsed = release(V206_ASSETS);

  it('round-trips a release', () => {
    const storage = memoryStorage();
    expect(readCachedRelease(storage)).toBeNull();
    writeCachedRelease(storage, parsed);
    expect(readCachedRelease(storage)?.tag).toBe('v2.0.6');
  });

  it('ignores bad JSON, old entries and missing storage', () => {
    const storage = memoryStorage();
    storage.setItem(CACHE_KEY, '{not json');
    expect(readCachedRelease(storage)).toBeNull();
    storage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now() - 31 * 60 * 1000, release: parsed }));
    expect(readCachedRelease(storage)).toBeNull();
    expect(readCachedRelease(null)).toBeNull();
  });
});
