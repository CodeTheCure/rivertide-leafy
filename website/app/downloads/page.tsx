import type { Metadata } from 'next';
import Link from 'next/link';
import { LeafyDownloads } from '@/components/downloads/LeafyDownloads';
import { pageMetadata } from '@/lib/metadata';

export const metadata: Metadata = pageMetadata({
  title: 'Download',
  description: 'Download Leafy for macOS, Windows or Linux. Free, with no account and no trial.',
  path: '/downloads/',
});

export default function DownloadsPage() {
  return (
    <main id="main">
      <section className="rt-section downloads-intro" aria-labelledby="downloads-title">
        <div className="rt-container">
          <h1 id="downloads-title" className="rt-display hero__title rt-unblur">
            Download Leafy.
          </h1>
          <p className="rt-lede downloads-intro__lede">
            Free, with no account and no trial. Pick the build for your computer.
          </p>
        </div>
      </section>

      <section className="rt-section downloads" data-chapter="Download" aria-labelledby="builds-title">
        <div className="rt-container">
          <h2 id="builds-title" className="rt-h2 rt-reveal">
            Pick your build.
          </h2>
          <LeafyDownloads />
          <div className="downloads__note">
            <p>On a phone or tablet? Leafy is a desktop app, so open this page on a computer.</p>
            <p>Windows and Linux builds are experimental: the fn key and pasting work differently there.</p>
            <p>
              First time installing?{' '}
              <Link href="/download/" className="rt-inline-link">
                Read the install guide
              </Link>
              .
            </p>
          </div>
        </div>
      </section>
    </main>
  );
}
