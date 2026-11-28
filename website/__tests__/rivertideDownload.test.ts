import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

/**
 * The Rivertide download resolver is a plain browser script in `public/`. It exports its pure
 * helpers through CommonJS when there is no DOM, which is what these tests use: detection,
 * asset matching against real release file names, and the cache/validation guards.
 */
const require = createRequire(import.meta.url);

interface Asset {
  readonly name: string;
  readonly url: string;
  readonly size: number | null;
}
interface Release {
  readonly tag: string;
  readonly assets: readonly Asset[];
  readonly url: string;
}
interface Platform {
  readonly os: 'mac' | 'windows' | 'linux' | null;
  readonly arch: 'arm64' | 'x64' | null;
  readonly mobile: boolean;
  readonly reason: string;
}
interface DownloadsApi {
  readonly RELEASES_LATEST: string;
  detectPlatform(input: Record<string, unknown>): Platform;
  targetsFor(platform: Platform): string[];
  parseRelease(payload: unknown): Release | null;
  pickAsset(release: Release | null, target: string): Asset | null;
  formatSize(bytes: number | null): string;
}

const downloads = require('../public/rivertide/download.js') as DownloadsApi;

/** The asset list GitHub reports for Rivertide v1.4.7 (rivertide-electron), not the Leafy repo. */
const V147_ASSETS = [
  'builder-debug.yml',
  'latest-linux.yml',
  'latest-mac.yml',
  'latest.yml',
  'Rivertide-1.4.7-arm64.dmg',
  'Rivertide-1.4.7-arm64.dmg.blockmap',
  'Rivertide-1.4.7.AppImage',
  'Rivertide-1.4.7.dmg',
  'Rivertide-1.4.7.dmg.blockmap',
  'Rivertide.Setup.1.4.7.exe',
  'Rivertide.Setup.1.4.7.exe.blockmap',
  'rivertide_1.4.7_amd64.deb'
];

function release(assets: readonly string[]): Release {
  const parsed = downloads.parseRelease({
    tag_name: 'v1.4.7',
    html_url: 'https://github.com/CodeTheCure/rivertide-electron/releases/tag/v1.4.7',
    assets: assets.map((name) => ({
      name,
      state: 'uploaded',
      size: 108_927_864,
      browser_download_url: `https://github.com/CodeTheCure/rivertide-electron/releases/download/v1.4.7/${name}`
    }))
  });
  if (!parsed) throw new Error('fixture did not parse');
  return parsed;
}

describe('detectPlatform', () => {
  it('reads a Windows visitor', () => {
    const platform = downloads.detectPlatform({
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131',
      platform: 'Win32',
      userAgentData: { platform: 'Windows', architecture: 'x86' }
    });
    expect(platform.os).toBe('windows');
    expect(platform.arch).toBe('x64');
    expect(platform.mobile).toBe(false);
  });

  it('reads a Linux visitor', () => {
    const platform = downloads.detectPlatform({
      userAgent: 'Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0',
      platform: 'Linux x86_64'
    });
    expect(platform.os).toBe('linux');
    expect(platform.arch).toBe('x64');
  });

  it('reads an Apple silicon Mac from Chromium high-entropy architecture', () => {
    const platform = downloads.detectPlatform({
      userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/131',
      platform: 'MacIntel',
      userAgentData: { platform: 'macOS', architecture: 'arm' }
    });
    expect(platform.os).toBe('mac');
    expect(platform.arch).toBe('arm64');
  });

  it('reads an Intel Mac from Safari’s WebGL renderer', () => {
    const platform = downloads.detectPlatform({
      userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Version/18 Safari/605.1.15',
      platform: 'MacIntel',
      webglRenderer: 'ANGLE (Apple, ANGLE Metal Renderer: Intel(R) Iris(TM) Plus Graphics, Unspecified Version)'
    });
    expect(platform.os).toBe('mac');
    expect(platform.arch).toBe('x64');
  });

  it('reads an Apple silicon Mac from Safari’s WebGL renderer', () => {
    const platform = downloads.detectPlatform({
      userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Version/18 Safari/605.1.15',
      platform: 'MacIntel',
      webglRenderer: 'ANGLE (Apple, ANGLE Metal Renderer: Apple M2, Unspecified Version)'
    });
    expect(platform.arch).toBe('arm64');
  });

  it('leaves the chip unknown rather than guessing Intel from "MacIntel"', () => {
    const platform = downloads.detectPlatform({
      userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Version/18 Safari/605.1.15',
      platform: 'MacIntel'
    });
    expect(platform.os).toBe('mac');
    expect(platform.arch).toBeNull();
  });

  it('treats an iPad reporting a Mac user agent as mobile', () => {
    const platform = downloads.detectPlatform({
      userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Version/18 Mobile Safari/605.1.15',
      platform: 'MacIntel',
      maxTouchPoints: 5
    });
    expect(platform.mobile).toBe(true);
    expect(platform.os).toBeNull();
  });

  it('treats Android as mobile and ChromeOS as unsupported', () => {
    expect(downloads.detectPlatform({ userAgent: 'Mozilla/5.0 (Linux; Android 15) Chrome/131' }).mobile).toBe(true);
    expect(
      downloads.detectPlatform({ userAgent: 'Mozilla/5.0 (X11; CrOS x86_64 14541.0.0)', platform: 'Linux x86_64' }).os
    ).toBeNull();
  });

  it('reports unknown for an empty browser', () => {
    expect(downloads.detectPlatform({}).os).toBeNull();
  });
});

describe('targetsFor', () => {
  it('points each detected platform at the right build', () => {
    expect(downloads.targetsFor({ os: 'windows', arch: 'x64' } as Platform)).toEqual(['windows-x64']);
    expect(downloads.targetsFor({ os: 'linux', arch: 'x64' } as Platform)).toEqual([
      'linux-appimage',
      'linux-deb'
    ]);
    expect(downloads.targetsFor({ os: 'mac', arch: 'arm64' } as Platform)).toEqual(['mac-arm64']);
    expect(downloads.targetsFor({ os: 'mac', arch: 'x64' } as Platform)).toEqual(['mac-x64']);
  });

  it('keeps the picker for an unknown Mac chip rather than guessing a DMG', () => {
    expect(downloads.targetsFor({ os: 'mac', arch: null } as Platform)).toEqual([]);
    expect(downloads.targetsFor({ os: null, arch: null } as Platform)).toEqual([]);
  });
});

describe('release assets', () => {
  const parsed = release(V147_ASSETS);

  it('parses the real asset list', () => {
    expect(parsed.tag).toBe('v1.4.7');
    expect(parsed.assets).toHaveLength(V147_ASSETS.length);
  });

  it('matches every OS to the file electron-builder uploaded, never a blockmap or metadata file', () => {
    expect(downloads.pickAsset(parsed, 'mac-arm64')?.name).toBe('Rivertide-1.4.7-arm64.dmg');
    expect(downloads.pickAsset(parsed, 'mac-x64')?.name).toBe('Rivertide-1.4.7.dmg');
    expect(downloads.pickAsset(parsed, 'windows-x64')?.name).toBe('Rivertide.Setup.1.4.7.exe');
    expect(downloads.pickAsset(parsed, 'linux-appimage')?.name).toBe('Rivertide-1.4.7.AppImage');
    expect(downloads.pickAsset(parsed, 'linux-deb')?.name).toBe('rivertide_1.4.7_amd64.deb');
  });

  it('builds the download URL from the release the API returned, not a hardcoded tag', () => {
    expect(downloads.pickAsset(parsed, 'windows-x64')?.url).toBe(
      'https://github.com/CodeTheCure/rivertide-electron/releases/download/v1.4.7/Rivertide.Setup.1.4.7.exe'
    );
  });

  it('returns null when a release does not carry that build', () => {
    const old = release(['Rivertide-1.3.1.dmg', 'latest-mac.yml']);
    expect(downloads.pickAsset(old, 'windows-x64')).toBeNull();
    expect(downloads.pickAsset(old, 'mac-x64')?.name).toBe('Rivertide-1.3.1.dmg');
  });

  it('rejects malformed API payloads and unfinished uploads', () => {
    expect(downloads.parseRelease(null)).toBeNull();
    expect(downloads.parseRelease({ tag_name: 'v1' })).toBeNull();
    expect(downloads.parseRelease({ tag_name: 'v1', assets: [] })).toBeNull();
    const halfUploaded = downloads.parseRelease({
      tag_name: 'v9.9.9',
      assets: [{ name: 'Rivertide-9.9.9.dmg', state: 'new', browser_download_url: 'https://example.test/x.dmg' }]
    });
    expect(halfUploaded).toBeNull();
  });

  it('formats the size for the picker cards', () => {
    expect(downloads.formatSize(184_000_000)).toBe('175 MB');
    expect(downloads.formatSize(1_500_000_000)).toBe('1.4 GB');
    expect(downloads.formatSize(null)).toBe('');
    expect(downloads.formatSize(Number.NaN)).toBe('');
  });
});
