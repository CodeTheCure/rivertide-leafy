import { describe, expect, it } from 'vitest';
import { markdownToPlain } from '../../src/shared/markdown';

describe('markdownToPlain', () => {
  it('keeps the words and drops the marks chat replies use', () => {
    expect(markdownToPlain('Here is a **bold** point and a [link](https://example.com).')).toBe('Here is a bold point and a link.');
    expect(markdownToPlain('## Plan\n\n- One\n- Two\n\n> A quote')).toBe('Plan One Two A quote');
    expect(markdownToPlain('| Drug | Dose |\n| --- | --- |\n| Zofran | 8 mg |')).toBe('Drug Dose Zofran 8 mg');
  });

  it('unwraps nested emphasis and leaves a lone star alone', () => {
    expect(markdownToPlain('**a *b* c**')).toBe('a b c');
    expect(markdownToPlain('***both***')).toBe('both');
    expect(markdownToPlain('**2 * 3 = 6**')).toBe('2 * 3 = 6');
  });

  it('keeps code intact, including pipes and stars, and drops the fences', () => {
    expect(markdownToPlain('Use `npm test` and\n```js\nconst x = 1;\n```')).toBe('Use npm test and const x = 1;');
    expect(markdownToPlain('Run `a | b` now.')).toBe('Run a | b now.');
    expect(markdownToPlain('```\nselect * from t;\n```')).toBe('select * from t;');
  });

  it('keeps plain text and collapses extra spaces', () => {
    expect(markdownToPlain('  hello   there ')).toBe('hello there');
  });
});
