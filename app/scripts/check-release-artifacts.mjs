#!/usr/bin/env node
/**
 * Fails unless a release directory holds a complete, consistent set of installers:
 *
 *   macOS    .dmg + .zip + latest-mac.yml
 *   Windows  .exe + latest.yml
 *   Linux    .AppImage + .deb + latest-linux.yml
 *
 * and every file the latest*.yml metadata points at is present, non-empty and the right version.
 * electron-updater reads that metadata, so a release without the file it names would install
 * nothing — this catches it before the publish job creates the release.
 *
 * Usage: node scripts/check-release-artifacts.mjs <dir> <tag>
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';

function fail(message) {
  process.stderr.write(`::error::${message}\n`);
  process.exit(1);
}

const [dir, tag] = process.argv.slice(2);
if (!dir || !tag) fail('usage: check-release-artifacts.mjs <dir> <tag>');
if (!/^v\d+\.\d+\.\d+$/.test(tag)) fail(`'${tag}' is not a v<major>.<minor>.<patch> tag`);
const version = tag.slice(1);

let entries;
try {
  entries = readdirSync(dir);
} catch (error) {
  fail(`could not read ${dir}: ${error instanceof Error ? error.message : String(error)}`);
}

const files = new Map();
for (const entry of entries) {
  const path = join(dir, entry);
  let stats;
  try {
    stats = statSync(path);
  } catch {
    continue;
  }
  if (!stats.isFile()) continue;
  files.set(entry, stats.size);
}
if (files.size === 0) fail(`${dir} is empty`);

const problems = [];

function requireOne(label, pattern) {
  const matches = [...files.keys()].filter((name) => pattern.test(name));
  if (matches.length === 0) problems.push(`${label} is missing (looked for ${pattern})`);
  return matches;
}

requireOne('the macOS DMG', /\.dmg$/i);
requireOne('the macOS update zip', /\.zip$/i);
requireOne('the Windows installer', /\.exe$/i);
requireOne('the Linux AppImage', /\.AppImage$/);
requireOne('the Linux .deb', /\.deb$/i);

/** Reads the file names and version out of electron-builder's update metadata without a YAML dep. */
function checkMetadata(name) {
  const size = files.get(name);
  if (size === undefined) {
    problems.push(`${name} is missing`);
    return;
  }
  if (size === 0) {
    problems.push(`${name} is empty`);
    return;
  }

  let text;
  try {
    text = readFileSync(join(dir, name), 'utf8');
  } catch (error) {
    problems.push(`could not read ${name}: ${error instanceof Error ? error.message : String(error)}`);
    return;
  }

  const found = text.match(/^version:\s*['"]?([^'"\s]+)/m);
  if (!found) problems.push(`${name} has no version`);
  else if (found[1] !== version) problems.push(`${name} says version ${found[1]}, expected ${version}`);

  // Latest yml files can list each artifact twice (files[].url and path).
  const references = new Set();
  for (const match of text.matchAll(/^\s*(?:-\s*)?url:\s*['"]?([^'"\n]+)/gm)) references.add(match[1].trim());
  for (const match of text.matchAll(/^path:\s*['"]?([^'"\n]+)/gm)) references.add(match[1].trim());
  if (references.size === 0) problems.push(`${name} names no file`);

  for (const reference of references) {
    let referenced = reference;
    try {
      referenced = decodeURIComponent(reference);
    } catch {
      /* keep the raw value */
    }
    referenced = basename(referenced);
    const bytes = files.get(referenced);
    if (bytes === undefined) problems.push(`${referenced} is named by ${name} but was not built`);
    else if (bytes === 0) problems.push(`${referenced} is empty`);
  }
}

checkMetadata('latest-mac.yml');
checkMetadata('latest.yml');
checkMetadata('latest-linux.yml');

for (const [name, size] of files) {
  if (size === 0) problems.push(`${name} is empty`);
}

if (problems.length > 0) fail(`${tag}: ${problems.join('; ')}`);

const total = [...files.values()].reduce((sum, size) => sum + size, 0);
process.stdout.write(
  `${tag}: ${files.size} files, ${(total / (1024 * 1024)).toFixed(1)} MB, all platforms and update metadata present\n`
);
