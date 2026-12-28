import { useCallback, useState } from 'react';

const STORAGE_KEY = 'leafy:appointment-left-out';
const MAX_KEPT = 500;

function read(): ReadonlySet<string> {
  try {
    const saved: unknown = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? '[]');
    return new Set(Array.isArray(saved) ? saved.filter((id): id is string => typeof id === 'string') : []);
  } catch {
    return new Set();
  }
}

/** Lines the person unticked. Remembered, so nobody has to do it twice. */
export function useLeftOut() {
  const [leftOut, setLeftOut] = useState(read);
  const toggle = useCallback((id: string) => setLeftOut((current) => {
    const next = new Set(current);
    if (!next.delete(id)) next.add(id);
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify([...next].slice(-MAX_KEPT)));
    } catch {
      // Still works for this visit.
    }
    return next;
  }), []);
  return { leftOut, toggle };
}
