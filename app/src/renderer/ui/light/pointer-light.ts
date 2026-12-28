/** Tells the lit control under the pointer where the light is (`--mx`, `--my`, in px). One listener for the window. */
const LIT = '.rt-btn, .rt-icon-btn, .lit, .history-row, .note-row, .doc-row, .chat-session, .knowledge-fact, .reminder-row';

export function installPointerLight(target: Window = window): () => void {
  const onMove = (event: PointerEvent) => {
    const element = event.target instanceof Element ? event.target.closest<HTMLElement>(LIT) : null;
    if (!element) return;
    const box = element.getBoundingClientRect();
    element.style.setProperty('--mx', `${Math.round(event.clientX - box.left)}px`);
    element.style.setProperty('--my', `${Math.round(event.clientY - box.top)}px`);
  };
  target.addEventListener('pointermove', onMove, { passive: true });
  return () => target.removeEventListener('pointermove', onMove);
}
