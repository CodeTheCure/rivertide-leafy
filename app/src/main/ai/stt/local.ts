/**
 * On-device transcription with whisper.cpp's `whisper-cli`. The binary and model must already be
 * on disk (never downloaded automatically). The WAV goes to a private temp file that is always
 * deleted afterwards.
 */

import {
  accessSync, constants as fsConstants, existsSync, lstatSync, mkdirSync, readdirSync, readlinkSync, symlinkSync, unlinkSync,
  type Dirent,
} from 'node:fs';
import { rm, writeFile } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { createHash, randomBytes } from 'node:crypto';
import type { ExecFn, ExecOptions } from '../../os/exec';
import { SttError } from './errors';
import { parseWhisperCliOutput, type ParsedTranscription } from './guard';

export const LOCAL_STT_TIMEOUT_MS = 120_000;
export const WHISPER_CLI_CANDIDATES: readonly string[] = [
  '/opt/homebrew/bin/whisper-cli',
  '/usr/local/bin/whisper-cli',
  '/usr/bin/whisper-cli',
];

/** SONAME links that whisper.cpp's Linux builds ask the loader for. */
export const WHISPER_LIBRARY_SONAMES: Readonly<Record<string, readonly string[]>> = {
  'libwhisper.so': ['libwhisper.so.1'],
  'libggml.so': ['libggml.so.0', 'libggml.so.1'],
  'libggml-base.so': ['libggml-base.so.0', 'libggml-base.so.1'],
  'libggml-cpu.so': ['libggml-cpu.so.0', 'libggml-cpu.so.1'],
};

const LIBRARY_FILE_RE = /^(lib.+?\.so)(?:\.(\d+(?:\.\d+)*))?$/;

export function isExecutable(path: string): boolean {
  try {
    accessSync(path, fsConstants.X_OK);
    return true;
  } catch {
    return false; // missing or not executable: the caller tries the next candidate
  }
}

export function isReadable(path: string): boolean {
  try {
    accessSync(path, fsConstants.R_OK);
    return true;
  } catch {
    return false; // missing model file: reported as not configured
  }
}

/** The configured binary if it is executable, else the first common install location that is. */
export function findWhisperCli(configured: string, check: (path: string) => boolean = isExecutable): string | null {
  const candidates = configured.trim() ? [configured.trim(), ...WHISPER_CLI_CANDIDATES] : WHISPER_CLI_CANDIDATES;
  return candidates.find((candidate) => check(candidate)) ?? null;
}

export interface WhisperLibraryLinkOptions {
  /** Folder for links when the binary's own folder is read-only. Defaults to a per-user cache folder. */
  readonly fallbackDir?: string;
}

function isWritableDir(dir: string): boolean {
  try {
    accessSync(dir, fsConstants.W_OK);
    return true;
  } catch {
    return false;
  }
}

function defaultFallbackDir(binaryDir: string): string {
  const cache = process.env.XDG_CACHE_HOME?.trim() || join(homedir(), '.cache');
  const key = createHash('sha1').update(binaryDir).digest('hex').slice(0, 8);
  return join(cache, 'leafy', `whisper-libs-${key}`);
}

function compareVersions(a: string, b: string): number {
  const partsA = a.split('.').map(Number);
  const partsB = b.split('.').map(Number);
  for (let i = 0; i < Math.max(partsA.length, partsB.length); i += 1) {
    const diff = (partsA[i] ?? 0) - (partsB[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

/**
 * Decides which links a folder needs, as link name -> real library file beside the binary.
 * Every `lib*.so*` real file is covered, not just a fixed list; the newest version wins, and
 * whisper.cpp's known sonames (including a major version that is not shipped) point at the
 * newest matching library or the newest one overall.
 */
function planLibraryLinks(entries: readonly Dirent[]): Map<string, string> {
  const versioned = new Map<string, string[]>(); // base name -> version suffixes found as real files
  const plain = new Set<string>(); // real files without a version suffix, e.g. libggml.so
  for (const entry of entries) {
    if (!entry.isFile()) continue; // links are outputs, never sources
    const match = LIBRARY_FILE_RE.exec(entry.name);
    const base = match?.[1];
    if (!base) continue;
    if (match[2]) {
      const versions = versioned.get(base) ?? [];
      versions.push(match[2]);
      versioned.set(base, versions);
    } else {
      plain.add(base);
    }
  }

  const links = new Map<string, string>();
  const add = (name: string, source: string): void => {
    if (source !== name && !plain.has(name) && !links.has(name)) links.set(name, source);
  };
  const bases = new Set([...versioned.keys(), ...plain.keys(), ...Object.keys(WHISPER_LIBRARY_SONAMES)]);
  for (const base of bases) {
    const versions = versioned.get(base) ?? [];
    const known = WHISPER_LIBRARY_SONAMES[base] ?? [];
    if (versions.length === 0) {
      // Only an unversioned real library: point the known sonames at it.
      if (plain.has(base)) for (const alias of known) add(alias, base);
      continue;
    }
    const newest = (major?: string): string | null => {
      let best: string | null = null;
      for (const version of versions) {
        if (major !== undefined && version.split('.')[0] !== major) continue;
        if (best === null || compareVersions(version, best) > 0) best = version;
      }
      return best;
    };
    const newestVersion = newest();
    if (newestVersion === null) continue;
    add(base, `${base}.${newestVersion}`);
    const majors = new Set(versions.map((version) => version.split('.')[0] ?? ''));
    for (const alias of known) {
      const major = alias.slice(base.length + 1);
      if (/^\d+$/.test(major)) majors.add(major);
    }
    for (const major of majors) {
      add(`${base}.${major}`, `${base}.${newest(major) ?? newestVersion}`);
    }
  }
  return links;
}

/** Creates or refreshes one symlink; leaves real files and links that already point at `target` alone. */
function ensureSymlink(target: string, linkPath: string): void {
  try {
    const stat = lstatSync(linkPath);
    if (!stat.isSymbolicLink()) return; // a real file is already there: leave it
    if (readlinkSync(linkPath) === target) return;
    unlinkSync(linkPath); // stale link from an older install
  } catch {
    // missing: create it below
  }
  try {
    symlinkSync(target, linkPath);
  } catch {
    // racing process or read-only mount: whisper-cli will report what it cannot load
  }
}

/**
 * Makes sure the linker finds whisper.cpp's shared libraries on Linux. All real `lib*.so*` files
 * in the binary's folder are covered (not just a fixed list), links are created or refreshed
 * beside the binary, and when that folder is read-only (for example a root-owned `/usr/bin`)
 * the links go into a writable per-user folder instead. Returns the folder to add to
 * LD_LIBRARY_PATH.
 */
export function ensureLinuxSharedLibraryLinks(binaryPath: string, options: WhisperLibraryLinkOptions = {}): string {
  const dir = dirname(binaryPath);
  if (process.platform !== 'linux' || !existsSync(dir)) return dir;
  try {
    let entries: Dirent[];
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return dir; // unreadable folder: let whisper-cli report its own loading error
    }
    const links = planLibraryLinks(entries);
    if (links.size === 0) return dir;

    let linkDir = dir;
    if (!isWritableDir(dir)) {
      linkDir = options.fallbackDir ?? defaultFallbackDir(dir);
      mkdirSync(linkDir, { recursive: true, mode: 0o700 });
    }
    for (const [name, source] of links) {
      ensureSymlink(join(dir, source), join(linkDir, name));
    }
    return linkDir;
  } catch {
    return dir; // unwritable folders: let whisper-cli report its own loading error
  }
}

export interface LocalSttInput {
  readonly binary: string;
  readonly model: string;
  readonly language: string;
  readonly prompt?: string;
  readonly signal?: AbortSignal;
}

export function whisperArgs(input: Omit<LocalSttInput, 'binary' | 'signal'>, wavPath: string): string[] {
  const args = ['-m', input.model, '-f', wavPath, '-nt', '-np', '-l', input.language || 'auto'];
  return input.prompt ? [...args, '--prompt', input.prompt] : args;
}

export async function transcribeLocal(exec: ExecFn, input: LocalSttInput, wav: Uint8Array): Promise<ParsedTranscription> {
  const wavPath = join(tmpdir(), `leafy-${randomBytes(6).toString('hex')}.wav`);
  try {
    await writeFile(wavPath, wav, { mode: 0o600 });
    const libDir = ensureLinuxSharedLibraryLinks(input.binary);
    const libraryPath = process.platform === 'linux' && existsSync(libDir)
      ? [...new Set([libDir, dirname(input.binary), process.env.LD_LIBRARY_PATH])].filter((part): part is string => Boolean(part)).join(':')
      : null;
    const options: ExecOptions = libraryPath
      ? { timeoutMs: LOCAL_STT_TIMEOUT_MS, signal: input.signal, env: { ...process.env, LD_LIBRARY_PATH: libraryPath } }
      : { timeoutMs: LOCAL_STT_TIMEOUT_MS, signal: input.signal };
    const result = await exec(input.binary, whisperArgs(input, wavPath), options);
    if (result.error === 'aborted') throw new SttError('cancelled', 'local');
    if (result.timedOut) throw new SttError('timeout', 'local');
    if (result.error === 'program not found' || result.error === 'program not executable') throw new SttError('local-missing', 'local');
    if (!result.ok) throw new SttError('local-failed', 'local', { cause: new Error(`${result.error}: ${result.stderr.slice(0, 300)}`) });
    return parseWhisperCliOutput(result.stdout, null);
  } finally {
    await rm(wavPath, { force: true });
  }
}
