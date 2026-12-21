/**
 * Markdown helpers shared by main and the renderer. `markdownToPlain` turns the Markdown subset
 * chat replies use (bold, italic, code, links, headings, lists, quotes, tables and fenced code)
 * into one plain line for chat previews and other one-line places.
 */

const FENCED_CODE_RE = /^[ \t]{0,3}(?:```|~~~)[^\n]*\n([\s\S]*?)^[ \t]{0,3}(?:```|~~~)[ \t]*$/gm;
const STRAY_FENCE_RE = /^[ \t]{0,3}(?:```|~~~)[^\n]*$/gm;
const PLACEHOLDER_RE = /\u0000(\d+)\u0000/g;

export function markdownToPlain(markdown: string): string {
  // Code (fenced and inline) is kept as-is in a placeholder so its stars, pipes and hashes survive.
  const codeBlocks: string[] = [];
  const stash = (code: string): string => `\u0000${codeBlocks.push(code) - 1}\u0000`;
  let text = markdown.replace(/\r\n?/g, '\n');
  text = text.replace(FENCED_CODE_RE, (_match, code: string) => stash(code));
  text = text.replace(STRAY_FENCE_RE, '');
  text = text.replace(/`([^`]+)`/g, (_match, code: string) => stash(code));
  // Images and links: keep the visible words.
  text = text.replace(/!\[([^\]]*)\]\([^)\s]*(?:\s+"[^"]*")?\)/g, '$1');
  text = text.replace(/\[([^\]]+)\]\((?:https?:\/\/|mailto:)[^)\s]+\)/g, '$1');
  // Line-level marks: heading hashes, quote markers, list bullets and numbers.
  text = text.replace(/^[ \t]{0,3}#{1,6}[ \t]+/gm, '');
  text = text.replace(/^[ \t]{0,3}>[ \t]?/gm, '');
  text = text.replace(/^[ \t]*(?:[-*+•]|\d+[.)])[ \t]+/gm, '');
  // Table divider rows carry no words; pipes on table lines become spaces.
  text = text.replace(/^[ \t]*\|?[ \t]*:?-{2,}:?[ \t]*(?:\|[ \t]*:?-{2,}:?[ \t]*)*\|?[ \t]*$/gm, ' ');
  text = text.replace(/^.*\|.*$/gm, (line) => line.replace(/\|/g, ' '));
  // Inline marks: triple before double before single, so nested emphasis is fully unwrapped.
  text = text.replace(/\*\*\*([\s\S]+?)\*\*\*/g, '$1');
  text = text.replace(/\*\*([\s\S]+?)\*\*/g, '$1');
  text = text.replace(/__([\s\S]+?)__/g, '$1');
  text = text.replace(/(^|[^\w*])\*([^*\s][^*]*)\*(?![\w*])/g, '$1$2');
  text = text.replace(PLACEHOLDER_RE, (_match, index: string) => codeBlocks[Number(index)] ?? '');
  return text.replace(/\s+/g, ' ').trim();
}
