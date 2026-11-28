'use client';

import { Download } from 'lucide-react';
import { DOWNLOAD_URL } from '@/lib/site';
import { pickAsset } from '@/lib/leafyDownloads';
import { useLatestRelease } from './useLatestRelease';

/**
 * "Download for Mac" that downloads the newest DMG straight from GitHub. The href starts as the
 * downloads page, so it is a working link even before the release resolves or without JavaScript.
 */
export function MacDownloadButton() {
  const { release } = useLatestRelease();
  const asset = pickAsset(release, 'mac-universal');

  return (
    <a href={asset?.url ?? DOWNLOAD_URL} className="rt-btn rt-btn--primary">
      <Download size={18} strokeWidth={1.75} aria-hidden="true" />
      Download for Mac
    </a>
  );
}
