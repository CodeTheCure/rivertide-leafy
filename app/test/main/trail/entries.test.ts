import { describe, expect, it } from 'vitest';
import {
  addEvent, cleanTitle, isExcluded, MAX_ENTRIES, observeWindow, prune, withoutExcluded, type TrailEntry,
} from '../../../src/main/trail/entries';

const T0 = Date.UTC(2026, 9, 15, 14, 0, 0);
const SEC = 1000;
const MIN = 60 * SEC;
const pages = { name: 'Pages', bundleId: 'com.apple.iWork.Pages' };
const safari = { name: 'Safari', bundleId: 'com.apple.Safari' };

describe('cleanTitle', () => {
  it.each([
    ['Letter to Dr. Lee - Google Chrome', 'Google Chrome', 'Letter to Dr. Lee'],
    ['Letter — Mozilla Firefox', 'Firefox', 'Letter'],
    ['Refills - Google Chrome - Sam (Work)', 'Google Chrome', 'Refills'],
    ['Pages', 'Pages', ''],
    ['  spaced \n out\t title ', 'Notes', 'spaced out title'],
    ['left\u202Eright\u200B\u0007', 'Notes', 'leftright'],
  ])('%j in %s → %j', (title, app, expected) => {
    expect(cleanTitle(title, app)).toBe(expected);
  });

  it('caps very long titles', () => {
    expect(cleanTitle('word '.repeat(100), 'Notes').length).toBeLessThanOrEqual(81);
  });
});

describe('isExcluded', () => {
  it.each([
    [{ name: '1Password', bundleId: 'com.1password.1password' }, 'Vault'],
    [{ name: 'Bitwarden', bundleId: 'com.bitwarden.desktop' }, ''],
    [{ name: 'KeePassXC', bundleId: 'org.keepassxc.keepassxc' }, ''],
    [{ name: 'Passwords', bundleId: 'com.apple.Passwords' }, ''],
    [{ name: 'Keychain Access', bundleId: 'com.apple.keychainaccess' }, ''],
    [{ name: 'loginwindow', bundleId: 'com.apple.loginwindow' }, ''],
    [{ name: 'Leafy', bundleId: 'org.codethecure.leafy' }, 'Settings'],
    [{ name: 'Google Chrome', bundleId: 'com.google.Chrome' }, 'Results - Google Chrome (Incognito)'],
    [{ name: 'Firefox', bundleId: 'org.mozilla.firefox' }, 'Results — Mozilla Firefox — Private Browsing'],
    [{ name: 'Microsoft Edge', bundleId: 'com.microsoft.edgemac' }, 'Results - InPrivate - Microsoft Edge'],
    [{ name: 'Google Chrome', bundleId: 'com.google.Chrome' }, 'Bitwarden Web Vault'],
  ])('always leaves out %o %j', (app, title) => {
    expect(isExcluded(app, title, [])).toBe(true);
  });

  it('leaves out what the person listed, by app name, bundle id or a word in the title', () => {
    expect(isExcluded(safari, 'News', ['safari'])).toBe(true);
    expect(isExcluded(safari, 'News', ['com.apple.Safari'])).toBe(true);
    expect(isExcluded({ name: 'Google Chrome', bundleId: 'com.google.Chrome' }, 'News', ['chrome'])).toBe(true);
    expect(isExcluded(safari, 'MyChart - Test results', ['mychart'])).toBe(true);
  });

  it('keeps ordinary windows, and ignores blank exclusions', () => {
    expect(isExcluded(safari, 'Refill options', ['', '  '])).toBe(false);
    expect(isExcluded(pages, 'A private matter', [])).toBe(false);
  });
});

describe('observeWindow', () => {
  it('extends the same window instead of adding a copy', () => {
    const first = observeWindow([], { app: pages, title: 'Letter' }, T0);
    const second = observeWindow(first, { app: pages, title: 'Letter' }, T0 + 5 * SEC);
    expect(second).toHaveLength(1);
    expect(second[0]).toMatchObject({ kind: 'window', startedAt: T0, lastSeenAt: T0 + 5 * SEC });
  });

  it('adds an entry when the app or the title changes', () => {
    let entries = observeWindow([], { app: pages, title: 'Letter' }, T0);
    entries = observeWindow(entries, { app: pages, title: 'List' }, T0 + 5 * SEC);
    entries = observeWindow(entries, { app: safari, title: 'News' }, T0 + 10 * SEC);
    expect(entries.map((entry) => entry.kind === 'window' && entry.title)).toEqual(['Letter', 'List', 'News']);
  });

  it('starts a new stretch after a long gap, so time away is not counted', () => {
    const first = observeWindow([], { app: pages, title: 'Letter' }, T0);
    const later = observeWindow(first, { app: pages, title: 'Letter' }, T0 + 20 * MIN);
    expect(later).toHaveLength(2);
  });
});

describe('prune', () => {
  const entries: TrailEntry[] = [
    { kind: 'window', app: pages, title: 'Old', startedAt: T0 - 5 * 60 * MIN, lastSeenAt: T0 - 4.5 * 60 * MIN },
    { kind: 'event', event: 'note', text: 'Old note', app: null, at: T0 - 4.2 * 60 * MIN },
    { kind: 'window', app: pages, title: 'Spans', startedAt: T0 - 5 * 60 * MIN, lastSeenAt: T0 - MIN },
    { kind: 'event', event: 'note', text: 'New note', app: null, at: T0 - MIN },
  ];

  it('drops everything older than the retention window', () => {
    const kept = prune(entries, T0, 4);
    expect(kept.map((entry) => (entry.kind === 'window' ? entry.title : entry.text))).toEqual(['Spans', 'New note']);
  });

  it('forgets the part of a long stretch that is too old', () => {
    const [spans] = prune(entries, T0, 4);
    expect(spans).toMatchObject({ startedAt: T0 - 4 * 60 * MIN });
  });

  it('keeps a hard cap on the number of entries', () => {
    let many: readonly TrailEntry[] = [];
    for (let i = 0; i < MAX_ENTRIES + 50; i += 1) many = addEvent(many, { event: 'command', text: `Open ${i}`, app: null }, T0 + i);
    const kept = prune(many, T0 + 1000, 4);
    expect(kept).toHaveLength(MAX_ENTRIES);
    expect(kept.at(-1)).toMatchObject({ text: `Open ${MAX_ENTRIES + 49}` });
  });
});

describe('withoutExcluded', () => {
  it('removes what is already kept when the person adds an exclusion', () => {
    const entries: TrailEntry[] = [
      { kind: 'window', app: safari, title: 'MyChart', startedAt: T0, lastSeenAt: T0 },
      { kind: 'event', event: 'dictation', text: '', app: 'Safari', at: T0 },
      { kind: 'event', event: 'note', text: 'MyChart password', app: null, at: T0 },
      { kind: 'window', app: pages, title: 'Letter', startedAt: T0, lastSeenAt: T0 },
    ];
    expect(withoutExcluded(entries, ['mychart'])).toHaveLength(2);
    expect(withoutExcluded(entries, ['safari'])).toHaveLength(2);
  });
});
