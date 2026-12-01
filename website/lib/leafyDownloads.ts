/**
 * Leafy downloads — works out the visitor's operating system and points each download row at the
 * matching file in the newest published GitHub release.
 *
 * The release tag is never hardcoded: the page asks GitHub for `releases/latest` and picks the
 * asset by file-name pattern, so a new release appears without a site deploy. Every function here
 * is pure (no DOM, no network) so it can be tested in Node; the page component supplies the
 * browser bits.
 *
 * Leafy is released from `rivertide-leafy`. Rivertide is a different app with its own repository
 * (`rivertide-electron`) and its own resolver in `public/rivertide/download.js`.
 */

export const REPO = 'CodeTheCure/rivertide-leafy';
export const RELEASES_LATEST = `https://github.com/${REPO}/releases/latest`;
export const API_LATEST = `https://api.github.com/repos/${REPO}/releases/latest`;
export const CACHE_KEY = 'leafy.latest-release.v1';
export const CACHE_TTL_MS = 30 * 60 * 1000;
export const REQUEST_TIMEOUT_MS = 8000;

export type Os = 'mac' | 'windows' | 'linux';
export type Arch = 'arm64' | 'x64';
export type TargetId = 'mac-universal' | 'windows-x64' | 'linux-appimage' | 'linux-deb';

export interface Platform {
  readonly os: Os | null;
  readonly arch: Arch | null;
  readonly mobile: boolean;
  readonly reason: string;
}

export interface PlatformInput {
  readonly userAgent?: string;
  readonly platform?: string;
  readonly userAgentData?: { readonly platform?: string; readonly architecture?: string } | null;
  readonly maxTouchPoints?: number;
  readonly webglRenderer?: string;
}

export interface Asset {
  readonly name: string;
  readonly url: string;
  readonly size: number | null;
}

export interface Release {
  readonly tag: string;
  readonly assets: readonly Asset[];
  readonly url: string;
}

interface Target {
  readonly os: Os;
  readonly label: string;
  readonly detail: string;
  readonly match: (name: string) => boolean;
}

/**
 * One entry per downloadable file, matched against the release's asset names. The patterns are
 * loose on purpose so a change of version or arch spelling does not break the page. Blockmaps
 * and `latest*.yml` never end in the installer extension, so they are skipped automatically.
 */
export const TARGETS: Readonly<Record<TargetId, Target>> = {
  'mac-universal': {
    os: 'mac',
    label: 'Download for macOS',
    detail: 'Universal',
    match: (name) => /\.dmg$/i.test(name),
  },
  'windows-x64': {
    os: 'windows',
    label: 'Download for Windows',
    detail: 'Installer',
    match: (name) => /\.exe$/i.test(name),
  },
  'linux-appimage': {
    os: 'linux',
    label: 'Download for Linux',
    detail: 'AppImage',
    match: (name) => /\.AppImage$/i.test(name),
  },
  'linux-deb': {
    os: 'linux',
    label: 'Download for Linux',
    detail: '.deb',
    match: (name) => /\.deb$/i.test(name),
  },
};

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

/**
 * Works out { os, arch, mobile, reason } from the little the browser exposes.
 * os is 'mac' | 'windows' | 'linux' | null; arch is 'arm64' | 'x64' | null.
 */
export function detectPlatform(input: PlatformInput | null | undefined): Platform {
  const data = input ?? {};
  const ua = text(data.userAgent);
  const platform = text(data.platform);
  const uaPlatform = text(data.userAgentData?.platform);
  const touchPoints = typeof data.maxTouchPoints === 'number' ? data.maxTouchPoints : 0;

  const result: { os: Os | null; arch: Arch | null; mobile: boolean; reason: string } = {
    os: null,
    arch: null,
    mobile: false,
    reason: '',
  };

  // iPadOS reports a Mac user agent, with touch; phones and tablets have no desktop build.
  if (/iphone|ipad|ipod/i.test(ua) || (/mac/i.test(platform) && touchPoints > 1)) {
    result.mobile = true;
    result.reason = 'mobile';
    return result;
  }
  if (/android/i.test(ua)) {
    result.mobile = true;
    result.reason = 'mobile';
    return result;
  }
  if (/cros/i.test(ua) || uaPlatform === 'Chrome OS') {
    result.reason = 'chromeos';
    return result;
  }

  if (/mac/i.test(uaPlatform) || /mac/i.test(platform)) result.os = 'mac';
  else if (/win/i.test(uaPlatform) || /win/i.test(platform)) result.os = 'windows';
  else if (/linux/i.test(uaPlatform) || /linux/i.test(platform)) result.os = 'linux';
  else if (/windows/i.test(ua)) result.os = 'windows';
  else if (/mac os x/i.test(ua)) result.os = 'mac';
  else if (/x11|linux/i.test(ua)) result.os = 'linux';

  const uaArch = text(data.userAgentData?.architecture);
  if (/arm/i.test(uaArch) || /arm64|aarch64|macarm/i.test(platform)) result.arch = 'arm64';
  else if (/x86|x64|amd64/i.test(uaArch) || /win64|x86_64|amd64/i.test(platform)) result.arch = 'x64';

  // A Mac's platform string is "MacIntel" even on Apple silicon, so only trust an explicit
  // signal (Chromium's architecture) or the WebGL renderer string. Unknown stays unknown.
  if (result.os === 'mac' && !result.arch && typeof data.webglRenderer === 'string') {
    if (/apple\s*m\d|apple\s*gpu/i.test(data.webglRenderer)) result.arch = 'arm64';
    else if (/intel|amd|radeon|nvidia/i.test(data.webglRenderer)) result.arch = 'x64';
  }

  if (!result.os) result.reason = 'unknown';
  return result;
}

/** The asset rows to feature for a detected platform, most specific first. */
export function targetsFor(platform: Platform | null | undefined): TargetId[] {
  const os = platform?.os;
  // One universal DMG runs on both Apple silicon and Intel, so a Mac's chip never matters.
  if (os === 'mac') return ['mac-universal'];
  if (os === 'windows') return ['windows-x64'];
  if (os === 'linux') return ['linux-appimage', 'linux-deb'];
  return [];
}

/** Validates GitHub's payload and keeps only the fields the page uses. */
export function parseRelease(payload: unknown): Release | null {
  if (!isRecord(payload)) return null;
  const tag = text(payload.tag_name);
  if (!tag || !Array.isArray(payload.assets)) return null;

  const assets = payload.assets.flatMap((value): Asset[] => {
    if (!isRecord(value)) return [];
    const name = text(value.name);
    const url = text(value.browser_download_url);
    if (!name || !url) return [];
    if (value.state !== undefined && value.state !== 'uploaded') return [];
    return [{ name, url, size: typeof value.size === 'number' ? value.size : null }];
  });

  if (!assets.length) return null;
  return { tag, assets, url: text(payload.html_url) || RELEASES_LATEST };
}

/** The first asset a target matches, or null. */
export function pickAsset(release: Release | null | undefined, targetId: TargetId): Asset | null {
  const target = TARGETS[targetId];
  if (!release || !Array.isArray(release.assets)) return null;
  for (const asset of release.assets) {
    if (asset && target.match(asset.name)) return asset;
  }
  return null;
}

/** "184 MB", or '' when GitHub did not report a size. */
export function formatSize(bytes: number | null | undefined): string {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes >= 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`;
  if (bytes >= 1024 * 1024) return `${Math.round(bytes / (1024 * 1024))} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/** Reads the session cache, dropping malformed or expired entries. */
export function readCachedRelease(storage: Storage | null | undefined): Release | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(CACHE_KEY);
    if (!raw) return null;
    const cached: unknown = JSON.parse(raw);
    if (!isRecord(cached) || typeof cached.at !== 'number') return null;
    if (Date.now() - cached.at > CACHE_TTL_MS) return null;
    return parseRelease(cached.release);
  } catch {
    return null;
  }
}

/** Writes the session cache; private mode or a full quota just means tomorrow's fetch. */
export function writeCachedRelease(storage: Storage | null | undefined, release: Release): void {
  if (!storage) return;
  try {
    // Stored in the same shape readCachedRelease validates, so an old or edited entry can never
    // be trusted just because it is in sessionStorage.
    storage.setItem(
      CACHE_KEY,
      JSON.stringify({
        at: Date.now(),
        release: {
          tag_name: release.tag,
          html_url: release.url,
          assets: release.assets.map((asset) => ({
            name: asset.name,
            browser_download_url: asset.url,
            size: asset.size,
          })),
        },
      })
    );
  } catch {
    /* the page still works, it just asks GitHub again next time */
  }
}
