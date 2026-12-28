/** "Leafy", drawn cell by cell on Leafy's own grid. Rows are ten high, with three more for the y's tail. */
const L = ['##.....', '##.....', '##.....', '##.....', '##.....', '##.....', '##.....', '##.....', '#######', '#######', '', '', ''];
const E = ['', '', '', '.#####.', '#######', '##...##', '#######', '##.....', '#######', '.######', '', '', ''];
const A = ['', '', '', '.#####.', '#######', '.....##', '.######', '##...##', '#######', '.######', '', '', ''];
const F = ['..####', '.#####', '.##...', '#####.', '#####.', '.##...', '.##...', '.##...', '.##...', '.##...', '', '', ''];
const Y = ['', '', '', '##...##', '##...##', '##...##', '##...##', '##...##', '#######', '.######', '.....##', '######.', '#####..'];

const WORD = [L, E, A, F, Y];
const GAP = 1;
export const LETTER_ROWS = 13;
export const LETTER_CAP_ROWS = 10;
export const LETTER_COLUMNS = WORD.reduce((sum, glyph) => sum + Math.max(...glyph.map((row) => row.length)), 0) + GAP * (WORD.length - 1);
/** Empty cells around the word so its blur never touches the texture's edge. */
export const LETTER_MARGIN = 2;

/** Red holds the softened outline, green the rounded height used for the way light bends. */
export function letteringCanvas(cell = 40): HTMLCanvasElement | null {
  const width = (LETTER_COLUMNS + LETTER_MARGIN * 2) * cell;
  const height = (LETTER_ROWS + LETTER_MARGIN * 2) * cell;
  const flat = document.createElement('canvas');
  const out = document.createElement('canvas');
  flat.width = width;
  out.width = width;
  flat.height = height;
  out.height = height;
  const a = flat.getContext('2d');
  const b = out.getContext('2d');
  if (!a || !b) return null;
  a.fillStyle = '#fff';
  let x = LETTER_MARGIN;
  for (const glyph of WORD) {
    glyph.forEach((row, y) => {
      for (let i = 0; i < row.length; i += 1) if (row[i] === '#') a.fillRect((x + i) * cell, (y + LETTER_MARGIN) * cell, cell + 0.5, cell + 0.5);
    });
    x += Math.max(...glyph.map((row) => row.length)) + GAP;
  }
  const layer = (blur: number, color: string) => {
    const tint = document.createElement('canvas');
    tint.width = width;
    tint.height = height;
    const c = tint.getContext('2d');
    if (!c) return;
    c.fillStyle = '#000';
    c.fillRect(0, 0, width, height);
    c.filter = `blur(${blur}px)`;
    c.drawImage(flat, 0, 0);
    c.filter = 'none';
    c.globalCompositeOperation = 'multiply';
    c.fillStyle = color;
    c.fillRect(0, 0, width, height);
    b.globalCompositeOperation = 'lighter';
    b.drawImage(tint, 0, 0);
  };
  layer(cell * 0.24, '#f00');
  layer(cell * 0.52, '#0f0');
  return out;
}
