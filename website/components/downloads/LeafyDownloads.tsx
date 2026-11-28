'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { Apple, Download, Monitor, Terminal } from 'lucide-react';
import { RELEASES_LATEST, detectPlatform, formatSize, pickAsset, targetsFor, type Os, type Platform, type TargetId } from '@/lib/leafyDownloads';
import { useLatestRelease } from './useLatestRelease';

interface RowConfig {
  readonly id: TargetId;
  readonly label: string;
  readonly kind: string;
}

interface CardConfig {
  readonly os: Os;
  readonly title: string;
  readonly requirement: string;
  readonly icon: ReactNode;
  readonly rows: readonly RowConfig[];
}

const CARD_ICON = { size: 21, strokeWidth: 1.75, 'aria-hidden': true } as const;

const CARDS: readonly CardConfig[] = [
  {
    os: 'mac',
    title: 'macOS',
    requirement: 'macOS 13 Ventura or later',
    icon: <Apple {...CARD_ICON} />,
    rows: [{ id: 'mac-universal', label: 'Universal · Apple silicon or Intel', kind: 'DMG' }],
  },
  {
    os: 'windows',
    title: 'Windows',
    requirement: 'Windows 10 or later · experimental',
    icon: <Monitor {...CARD_ICON} />,
    rows: [{ id: 'windows-x64', label: 'Windows installer', kind: 'EXE' }],
  },
  {
    os: 'linux',
    title: 'Linux',
    requirement: 'Most 64-bit distributions · experimental',
    icon: <Terminal {...CARD_ICON} />,
    rows: [
      { id: 'linux-appimage', label: 'AppImage', kind: 'Runs anywhere' },
      { id: 'linux-deb', label: 'Debian package', kind: 'DEB' },
    ],
  },
];

const BADGE: Readonly<Record<Os, string>> = {
  mac: 'Your Mac',
  windows: 'Your PC',
  linux: 'Your Linux',
};

/** The high-entropy user-agent hints are newer than TypeScript's DOM lib. */
interface UserAgentData {
  readonly platform?: string;
  readonly architecture?: string;
  readonly getHighEntropyValues?: (hints: readonly string[]) => Promise<{ readonly architecture?: string }>;
}

function userAgentData(): UserAgentData | null {
  return (navigator as Navigator & { readonly userAgentData?: UserAgentData }).userAgentData ?? null;
}

function webglRenderer(): string {
  try {
    const canvas = document.createElement('canvas');
    const gl = (canvas.getContext('webgl') ?? canvas.getContext('experimental-webgl')) as WebGLRenderingContext | null;
    if (!gl) return '';
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const renderer = info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    return typeof renderer === 'string' ? renderer : '';
  } catch {
    return '';
  }
}

/** Chromium exposes the real CPU architecture only through high-entropy hints. */
function highEntropyArch(): Promise<string> {
  const data = userAgentData();
  if (!data?.getHighEntropyValues) return Promise.resolve('');
  return data
    .getHighEntropyValues(['architecture'])
    .then((values) => (typeof values.architecture === 'string' ? values.architecture : ''))
    .catch(() => '');
}

function platformFromBrowser(uaArch: string): Platform {
  const data = userAgentData();
  return detectPlatform({
    userAgent: navigator.userAgent,
    platform: navigator.platform,
    userAgentData: data ? { platform: data.platform, architecture: uaArch || data.architecture } : null,
    maxTouchPoints: navigator.maxTouchPoints,
    webglRenderer: webglRenderer(),
  });
}

/**
 * The download rows. Every row links to the newest release page, so the page works without
 * JavaScript; once the release resolves each row points at its own file. If GitHub cannot be
 * reached the rows keep their working release-page links and one short line says so.
 */
export function LeafyDownloads() {
  const [platform, setPlatform] = useState<Platform | null>(null);
  const { release, failed } = useLatestRelease();

  useEffect(() => {
    let alive = true;
    void highEntropyArch().then((arch) => {
      if (alive) setPlatform(platformFromBrowser(arch));
    });
    return () => {
      alive = false;
    };
  }, []);

  const recommended = targetsFor(platform)[0] ?? null;

  return (
    <>
      {failed ? (
        <p className="downloads__status" role="status" aria-live="polite">
          GitHub did not answer just now, so these links open the latest release page instead.
        </p>
      ) : null}
      <div className="downloads__grid">
        {CARDS.map((card) => {
          const isYours = platform?.os === card.os;
          return (
            <article key={card.os} className="download-card" data-recommended={isYours || undefined}>
              <div className="download-card__head">
                <span className="download-card__icon">{card.icon}</span>
                <div>
                  <h3 className="download-card__title">{card.title}</h3>
                  <p className="download-card__requirement">{card.requirement}</p>
                </div>
                {isYours ? <span className="download-card__badge">{BADGE[card.os]}</span> : null}
              </div>
              <div className="download-card__rows">
                {card.rows.map((row) => {
                  const asset = release ? pickAsset(release, row.id) : null;
                  return (
                    <a
                      key={row.id}
                      className="download-row"
                      href={asset?.url ?? RELEASES_LATEST}
                      data-resolved={asset ? 'true' : undefined}
                      data-primary={isYours && recommended === row.id ? 'true' : undefined}
                    >
                      <span className="download-row__label">
                        <Download size={17} strokeWidth={1.75} aria-hidden="true" />
                        {row.label}
                      </span>
                      <span className="download-row__meta">
                        <span>{row.kind}</span>
                        <span>{formatSize(asset?.size ?? null)}</span>
                      </span>
                    </a>
                  );
                })}
              </div>
            </article>
          );
        })}
      </div>
    </>
  );
}
