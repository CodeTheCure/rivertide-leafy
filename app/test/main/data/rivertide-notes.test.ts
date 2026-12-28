import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { readRivertideNotes } from '../../../src/main/data/rivertide-notes';

let root: string;
let leafy: string;
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'leafy-rivertide-'));
  leafy = join(root, 'Leafy');
});
afterEach(() => rm(root, { recursive: true, force: true }));

const save = async (content: string) => {
  await mkdir(join(root, 'Rivertide'), { recursive: true });
  await writeFile(join(root, 'Rivertide', 'config.json'), content);
};

describe('readRivertideNotes', () => {
  it('says so when Rivertide has never run here', async () => {
    expect(await readRivertideNotes(leafy)).toBeNull();
  });

  it('returns health notes only, never keys, dictations or other notes', async () => {
    await save(JSON.stringify({
      groqApiKey: 'secret-key',
      history: [{ id: 'h', processedText: 'private email' }],
      knowledgeGraph: [
        { id: 'a', label: 'Sleep', content: 'Up at 3 AM.', category: 'health', updatedAt: Date.parse('2026-12-20T00:00:00Z') },
        { id: 'b', label: 'Job', content: 'Private work.', category: 'work', updatedAt: 1 },
        { id: 'c', label: 'Broken', category: 'health', updatedAt: 'soon' },
        null,
      ],
    }));
    const notes = await readRivertideNotes(leafy);
    expect(notes).toEqual([{ id: 'a', text: 'Sleep: Up at 3 AM.', at: '2026-12-20T00:00:00.000Z' }]);
    expect(JSON.stringify(notes)).not.toMatch(/secret|private/i);
  });

  it('explains a damaged file in plain words', async () => {
    await save('{ not json');
    await expect(readRivertideNotes(leafy)).rejects.toThrow('Close Rivertide and try again.');
  });
});
