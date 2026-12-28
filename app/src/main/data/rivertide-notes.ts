/**
 * Reads the health notes Rivertide keeps on this computer, only when the person asks.
 * Rivertide's file also holds dictations and settings. None of that leaves this function.
 */
import { readFile, stat } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { RivertideNote } from '../../shared/appointment';

const FOLDERS = ['Rivertide', 'rivertide'] as const;
const MAX_FILE_BYTES = 200 * 1024 * 1024;
const MAX_NOTES = 200;
const MAX_TEXT_CHARS = 500;

export function parseRivertideNotes(raw: string): readonly RivertideNote[] {
  const config = JSON.parse(raw) as { knowledgeGraph?: unknown } | null;
  const nodes = config && Array.isArray(config.knowledgeGraph) ? (config.knowledgeGraph as unknown[]) : [];
  return nodes.flatMap((node): RivertideNote[] => {
    if (!node || typeof node !== 'object') return [];
    const { id, label, content, category, updatedAt } = node as Record<string, unknown>;
    if (category !== 'health' || typeof id !== 'string' || typeof label !== 'string' || !label.trim()) return [];
    const at = new Date(typeof updatedAt === 'number' ? updatedAt : Number.NaN);
    if (Number.isNaN(at.getTime())) return [];
    const detail = typeof content === 'string' ? content.trim() : '';
    return [{ id: id.slice(0, 64), text: (detail ? `${label.trim()}: ${detail}` : label.trim()).slice(0, MAX_TEXT_CHARS), at: at.toISOString() }];
  }).sort((a, b) => b.at.localeCompare(a.at)).slice(0, MAX_NOTES);
}

/** Null when Rivertide has never run here. `userData` is Leafy's own folder, Rivertide's is beside it. */
export async function readRivertideNotes(userData: string): Promise<readonly RivertideNote[] | null> {
  for (const folder of FOLDERS) {
    const path = join(dirname(userData), folder, 'config.json');
    const info = await stat(path).catch(() => null);
    if (!info?.isFile()) continue;
    if (info.size > MAX_FILE_BYTES) throw new Error('Rivertide’s file is too large to read.');
    try {
      return parseRivertideNotes(await readFile(path, 'utf8'));
    } catch {
      throw new Error('Rivertide’s notes couldn’t be read. Close Rivertide and try again.');
    }
  }
  return null;
}
