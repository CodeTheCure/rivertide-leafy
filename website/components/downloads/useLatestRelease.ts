'use client';

import { useEffect, useState } from 'react';
import {
  API_LATEST,
  REQUEST_TIMEOUT_MS,
  parseRelease,
  readCachedRelease,
  writeCachedRelease,
  type Release,
} from '@/lib/leafyDownloads';

function safeSessionStorage(): Storage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

/** One GitHub request per page load, shared by every component that asks for the release. */
let pending: Promise<Release | null> | null = null;

function fetchLatest(): Promise<Release | null> {
  const storage = safeSessionStorage();
  const cached = readCachedRelease(storage);
  if (cached) return Promise.resolve(cached);
  if (typeof window.fetch !== 'function') return Promise.resolve(null);
  if (pending) return pending;

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  pending = window
    .fetch(API_LATEST, {
      headers: { Accept: 'application/vnd.github+json' },
      mode: 'cors',
      credentials: 'omit',
      signal: controller.signal,
    })
    .then((response) => {
      if (!response.ok) throw new Error(`GitHub answered ${response.status}`);
      return response.json();
    })
    .then((payload: unknown) => {
      const next = parseRelease(payload);
      if (!next) throw new Error('unexpected release payload');
      writeCachedRelease(storage, next);
      return next;
    })
    .catch(() => null)
    .finally(() => window.clearTimeout(timer))
    .then((release) => {
      // A failure is not cached, so the next component to ask gets a fresh try.
      if (!release) pending = null;
      return release;
    });

  return pending;
}

export interface LatestRelease {
  /** The newest release, or null until it arrives (or if GitHub never answers). */
  readonly release: Release | null;
  /** True only when the request finished without a release. */
  readonly failed: boolean;
}

/** The newest published Leafy release, cached for the session and never blocking the first paint. */
export function useLatestRelease(): LatestRelease {
  const [state, setState] = useState<LatestRelease>({ release: null, failed: false });

  useEffect(() => {
    let alive = true;
    void fetchLatest().then((release) => {
      if (alive) setState({ release, failed: !release });
    });
    return () => {
      alive = false;
    };
  }, []);

  return state;
}
