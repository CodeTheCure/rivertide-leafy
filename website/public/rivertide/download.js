/* Rivertide downloads — works out the visitor's operating system, then links the download
   buttons straight at the matching file in the newest published GitHub release.

   Rivertide is built and released from `rivertide-electron` — a different repository from Leafy
   (`rivertide-leafy`). Do not point these buttons at the Leafy releases: its assets are named
   Leafy-* and are a different app.

   The release tag is never hardcoded: the page asks GitHub for `releases/latest` and picks the
   asset by file-name pattern, so a new release is picked up as soon as it is published. If the
   OS (or, on a Mac, the chip) cannot be identified, the buttons stay on `download/`, the page
   that lists every build. Nothing here is required for the buttons to work: their plain hrefs
   are already correct without JavaScript. */
(function (global) {
  'use strict';

  var REPO = 'CodeTheCure/rivertide-electron';
  var RELEASES_LATEST = 'https://github.com/' + REPO + '/releases/latest';
  var API_LATEST = 'https://api.github.com/repos/' + REPO + '/releases/latest';
  var CACHE_KEY = 'rivertide.latest-release.v2';
  var CACHE_TTL_MS = 30 * 60 * 1000;
  var REQUEST_TIMEOUT_MS = 8000;

  /* One entry per downloadable file, matched against the release's asset names. The patterns
     are loose on purpose so a change of version or arch spelling does not break the site. */
  var TARGETS = {
    'mac-arm64': {
      os: 'mac',
      label: 'Download for macOS',
      detail: 'Apple silicon',
      match: function (name) {
        return /\.dmg$/i.test(name) && /(arm64|aarch64|apple[-_ ]?silicon)/i.test(name);
      }
    },
    'mac-x64': {
      os: 'mac',
      label: 'Download for macOS',
      detail: 'Intel',
      match: function (name) {
        return /\.dmg$/i.test(name) && !/(arm64|aarch64|apple[-_ ]?silicon)/i.test(name);
      }
    },
    'windows-x64': {
      os: 'windows',
      label: 'Download for Windows',
      detail: 'Installer',
      match: function (name) {
        return /\.exe$/i.test(name);
      }
    },
    'linux-appimage': {
      os: 'linux',
      label: 'Download for Linux',
      detail: 'AppImage',
      match: function (name) {
        return /\.AppImage$/i.test(name);
      }
    },
    'linux-deb': {
      os: 'linux',
      label: 'Download for Linux',
      detail: '.deb',
      match: function (name) {
        return /\.deb$/i.test(name);
      }
    }
  };

  var ICONS = {
    mac: '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M17.05 20.28c-.98.95-2.05.8-3.08.35-1.09-.46-2.09-.48-3.24 0-1.44.62-2.2.44-3.06-.35C2.79 15.25 3.51 7.59 9.05 7.31c1.35.07 2.29.74 3.08.8 1.18-.24 2.31-.93 3.57-.84 1.51.12 2.65.72 3.4 1.8-3.12 1.87-2.38 5.98.48 7.13-.57 1.5-1.31 2.99-2.54 4.09zM12.03 7.25c-.15-2.23 1.66-4.07 3.74-4.25.29 2.58-2.34 4.5-3.74 4.25z"/></svg>',
    windows: '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M3 4.9 10.6 3.8v7.7H3zM11.8 3.6 21 2.2v9.3h-9.2zM3 12.6h7.6v7.6L3 19.1zM11.8 12.6H21v9.2l-9.2-1.4z"/></svg>',
    linux: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8M12 17v4"/><path d="m8.5 8.5 2 2-2 2M13 13h3"/></svg>'
  };

  function text(value) {
    return typeof value === 'string' ? value : '';
  }

  /**
   * Pure: works out { os, arch, mobile, reason } from the little the browser exposes.
   * os is 'mac' | 'windows' | 'linux' | null; arch is 'arm64' | 'x64' | null.
   */
  function detectPlatform(input) {
    var data = input || {};
    var ua = text(data.userAgent);
    var platform = text(data.platform);
    var uaData = data.userAgentData;
    var uaPlatform = uaData && typeof uaData.platform === 'string' ? uaData.platform : '';
    var touchPoints = typeof data.maxTouchPoints === 'number' ? data.maxTouchPoints : 0;

    var result = { os: null, arch: null, mobile: false, reason: '' };

    // iPadOS reports a Mac user agent, with touch; phones/tablets have no desktop build.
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

    var uaArch = uaData && typeof uaData.architecture === 'string' ? uaData.architecture : '';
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

  /** Pure: the asset rows to feature for a detected platform, most specific first. */
  function targetsFor(platform) {
    var os = platform && platform.os;
    // Rivertide ships two DMGs, so a Mac with an unknown chip keeps the picker rather than
    // guessing and downloading the wrong binary.
    if (os === 'mac') {
      if (platform.arch === 'arm64') return ['mac-arm64'];
      if (platform.arch === 'x64') return ['mac-x64'];
      return [];
    }

    if (os === 'windows') return ['windows-x64'];
    if (os === 'linux') return ['linux-appimage', 'linux-deb'];
    return [];
  }

  /** Pure: validates GitHub's payload and keeps only the fields this page uses. */
  function parseRelease(payload) {
    if (!payload || typeof payload !== 'object') return null;
    var tag = text(payload.tag_name);
    if (!tag || !Array.isArray(payload.assets)) return null;
    var assets = payload.assets
      .filter(function (asset) {
        return (
          asset &&
          typeof asset === 'object' &&
          typeof asset.name === 'string' &&
          typeof asset.browser_download_url === 'string' &&
          (!asset.state || asset.state === 'uploaded')
        );
      })
      .map(function (asset) {
        return {
          name: asset.name,
          url: asset.browser_download_url,
          size: typeof asset.size === 'number' ? asset.size : null
        };
      });
    if (!assets.length) return null;
    return { tag: tag, assets: assets, url: text(payload.html_url) || RELEASES_LATEST };
  }

  /** Pure: the first asset a target matches, or null. */
  function pickAsset(release, targetId) {
    var target = TARGETS[targetId];
    if (!release || !target || !Array.isArray(release.assets)) return null;
    for (var i = 0; i < release.assets.length; i += 1) {
      var asset = release.assets[i];
      if (asset && target.match(String(asset.name))) return asset;
    }
    return null;
  }

  /** Pure: "184 MB", or '' when GitHub did not report a size. */
  function formatSize(bytes) {
    if (typeof bytes !== 'number' || !isFinite(bytes) || bytes <= 0) return '';
    if (bytes >= 1024 * 1024 * 1024) return (bytes / (1024 * 1024 * 1024)).toFixed(1) + ' GB';
    if (bytes >= 1024 * 1024) return Math.round(bytes / (1024 * 1024)) + ' MB';
    return Math.max(1, Math.round(bytes / 1024)) + ' KB';
  }

  function readCache(storage) {
    if (!storage) return null;
    try {
      var raw = storage.getItem(CACHE_KEY);
      if (!raw) return null;
      var cached = JSON.parse(raw);
      if (!cached || typeof cached.at !== 'number' || Date.now() - cached.at > CACHE_TTL_MS) return null;
      return parseRelease(cached.release);
    } catch (error) {
      return null;
    }
  }

  function writeCache(storage, release) {
    if (!storage) return;
    try {
      storage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), release: release }));
    } catch (error) {
      /* private mode / quota: the page still works, it just asks GitHub again next time */
    }
  }

  function webglRenderer(doc) {
    try {
      var canvas = doc.createElement('canvas');
      var gl = canvas.getContext('webgl') || canvas.getContext('experimental-webgl');
      if (!gl) return '';
      var info = gl.getExtension('WEBGL_debug_renderer_info');
      var renderer = info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
      return text(renderer);
    } catch (error) {
      return '';
    }
  }

  function highEntropyArch(win) {
    var nav = win.navigator;
    if (!nav || !nav.userAgentData || typeof nav.userAgentData.getHighEntropyValues !== 'function') {
      return Promise.resolve('');
    }
    return nav.userAgentData
      .getHighEntropyValues(['architecture'])
      .then(function (values) {
        return values && typeof values.architecture === 'string' ? values.architecture : '';
      })
      .catch(function () {
        return '';
      });
  }

  function currentPlatform(win, doc, uaArch) {
    var nav = win.navigator || {};
    return detectPlatform({
      userAgent: nav.userAgent,
      platform: nav.platform,
      userAgentData: nav.userAgentData
        ? { platform: nav.userAgentData.platform, architecture: uaArch || nav.userAgentData.architecture }
        : null,
      maxTouchPoints: nav.maxTouchPoints,
      webglRenderer: webglRenderer(doc)
    });
  }

  function loadLatestRelease(win, done) {
    var cached = readCache(win.sessionStorage);
    if (cached) {
      done(cached);
      return;
    }
    if (typeof win.fetch !== 'function') {
      done(null);
      return;
    }

    var controller = typeof win.AbortController === 'function' ? new win.AbortController() : null;
    var timer = win.setTimeout(function () {
      if (controller) controller.abort();
    }, REQUEST_TIMEOUT_MS);

    win
      .fetch(API_LATEST, {
        headers: { Accept: 'application/vnd.github+json' },
        mode: 'cors',
        credentials: 'omit',
        signal: controller ? controller.signal : undefined
      })
      .then(function (response) {
        if (!response.ok) throw new Error('GitHub answered ' + response.status);
        return response.json();
      })
      .then(function (payload) {
        var release = parseRelease(payload);
        if (!release) throw new Error('unexpected release payload');
        writeCache(win.sessionStorage, release);
        done(release);
      })
      .catch(function () {
        done(null);
      })
      .then(function () {
        win.clearTimeout(timer);
      });
  }

  function setText(doc, selector, value) {
    var element = doc.querySelector(selector);
    if (element) element.textContent = value;
  }

  function applyToButtons(doc, platform, targetId, asset) {
    var targets = doc.querySelectorAll('[data-rivertide-download]');
    var target = TARGETS[targetId];
    for (var i = 0; i < targets.length; i += 1) {
      var button = targets[i];
      if (target) {
        button.setAttribute('data-os', target.os);
        var label = button.querySelector('[data-rivertide-label]');
        if (label) label.textContent = target.label;
        if (target.detail) button.setAttribute('title', target.label + ' (' + target.detail + ')');
        var icon = button.querySelector('[data-rivertide-icon]');
        if (icon && ICONS[target.os]) icon.innerHTML = ICONS[target.os];
      }
      if (asset) {
        button.setAttribute('href', asset.url);
        button.setAttribute('data-rivertide-resolved', 'true');
      }
    }
  }

  function applyToCards(doc, release) {
    var cards = doc.querySelectorAll('[data-rivertide-target]');
    for (var i = 0; i < cards.length; i += 1) {
      var card = cards[i];
      var targetId = card.getAttribute('data-rivertide-target');
      var asset = pickAsset(release, targetId);
      if (!asset) continue;
      card.setAttribute('href', asset.url);
      card.setAttribute('data-rivertide-resolved', 'true');
      var size = doc.querySelector('[data-rivertide-size="' + targetId + '"]');
      if (size) size.textContent = formatSize(asset.size);
    }
  }

  function markRecommended(doc, platform) {
    var os = platform && platform.os;
    if (!os) return;
    var cards = doc.querySelectorAll('[data-rivertide-os]');
    for (var i = 0; i < cards.length; i += 1) {
      var card = cards[i];
      if (card.getAttribute('data-rivertide-os') !== os) continue;
      card.setAttribute('data-recommended', 'true');
      var badge = card.querySelector('[data-rivertide-badge]');
      if (badge) badge.hidden = false;
      // Mark the exact row we would send this visitor to.
      var primary = targetsFor(platform)[0];
      var row = primary ? card.querySelector('[data-rivertide-target="' + primary + '"]') : null;
      if (row) row.setAttribute('data-recommended-row', 'true');
    }
  }

  function boot(win, doc) {
    var buttons = doc.querySelectorAll('[data-rivertide-download]');
    var cards = doc.querySelectorAll('[data-rivertide-target]');
    var githubLink = doc.querySelector('[data-rivertide-github-link]');
    if (!buttons.length && !cards.length && !githubLink) return;

    highEntropyArch(win).then(function (uaArch) {
      var platform = currentPlatform(win, doc, uaArch);
      var targetIds = targetsFor(platform);

      // Phones and tablets cannot install the desktop build, so they get the longer, clearer label.
      if (githubLink && platform.mobile) {
        githubLink.textContent = 'See every downloadable version on GitHub';
      }

      markRecommended(doc, platform);

      // OS unknown, or a Mac whose chip we could not identify: the buttons keep pointing at the
      // download page, which lists every build. No guessing, no broken file.
      if (targetIds.length) applyToButtons(doc, platform, targetIds[0], null);

      // The picker page lists every build, so it asks GitHub even when this visitor's exact build
      // is ambiguous (all four rows get their file and size). The landing page only asks when it
      // has somewhere better to send the click.
      if (!targetIds.length && !cards.length) return;

      loadLatestRelease(win, function (release) {
        if (!release) {
          setText(
            doc,
            '[data-rivertide-status]',
            'Could not reach GitHub for the newest version. The links take you to the release page instead.'
          );
          return;
        }
        if (cards.length) applyToCards(doc, release);
        if (!targetIds.length) return;

        var asset = pickAsset(release, targetIds[0]);
        if (!asset) {
          setText(
            doc,
            '[data-rivertide-status]',
            'This release does not include a build for your computer yet. Check the download page for other options.'
          );
          return;
        }
        applyToButtons(doc, platform, targetIds[0], asset);
        if (cards.length) setText(doc, '[data-rivertide-status]', '');
      });
    });
  }

  var api = {
    REPO: REPO,
    RELEASES_LATEST: RELEASES_LATEST,
    TARGETS: TARGETS,
    detectPlatform: detectPlatform,
    targetsFor: targetsFor,
    parseRelease: parseRelease,
    pickAsset: pickAsset,
    formatSize: formatSize
  };

  if (typeof module === 'object' && module && module.exports) {
    // Node/vitest uses the pure helpers; the browser never sees this branch.
    module.exports = api;
    return;
  }

  global.RivertideDownloads = api;

  if (typeof document === 'undefined') return;
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () {
      boot(global, document);
    });
  } else {
    boot(global, document);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
