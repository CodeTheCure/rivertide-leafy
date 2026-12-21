// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { Markdown } from '../../../src/renderer/ui/components/Markdown';

afterEach(cleanup);

describe('Markdown', () => {
  it('renders fenced code blocks with their text untouched', () => {
    const { container } = render(<Markdown text={'Run this:\n\n```ts\nconst x = 1;\nconsole.log(x);\n```\n\nDone.'} />);

    const pre = container.querySelector('pre.rt-md-pre');
    expect(pre?.textContent).toBe('const x = 1;\nconsole.log(x);');
    expect(pre?.querySelector('code')).toBeTruthy();
    expect(container.querySelector('.rt-md-p')?.textContent).toBe('Run this:');
    expect(screen.getByText('Done.')).toBeTruthy();
  });

  it('renders blockquotes with inline formatting inside', () => {
    const { container } = render(<Markdown text={'> Rest and **drink** water.\n> Call if fever.'} />);

    const quote = container.querySelector('blockquote.rt-md-quote');
    expect(quote?.textContent).toContain('Rest and drink water.');
    expect(quote?.textContent).toContain('Call if fever.');
    expect(quote?.querySelector('strong')?.textContent).toBe('drink');
  });

  it('renders real heading elements from h1 to h6', () => {
    render(<Markdown text={'# One\n## Two\n### Three\n#### Four\n##### Five\n###### Six'} />);

    expect(screen.getByRole('heading', { level: 1, name: 'One' }).tagName).toBe('H1');
    expect(screen.getByRole('heading', { level: 2, name: 'Two' }).tagName).toBe('H2');
    expect(screen.getByRole('heading', { level: 3, name: 'Three' }).tagName).toBe('H3');
    expect(screen.getByRole('heading', { level: 4, name: 'Four' }).tagName).toBe('H4');
    expect(screen.getByRole('heading', { level: 5, name: 'Five' }).tagName).toBe('H5');
    expect(screen.getByRole('heading', { level: 6, name: 'Six' }).tagName).toBe('H6');
  });

  it('renders links and inline code inside bold', () => {
    render(<Markdown text={'**See [the guide](https://example.com/guide) and `dose` now**'} />);

    const link = screen.getByRole('link', { name: 'the guide' });
    expect(link.getAttribute('href')).toBe('https://example.com/guide');
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
    expect(link.closest('strong')).toBeTruthy();
    expect(link.parentElement?.querySelector('code')?.textContent).toBe('dose');
  });

  it('renders nested emphasis and leaves a lone asterisk as text', () => {
    const { container } = render(<Markdown text={'**bold with *italic* inside** and **2 * 3 = 6** and ***both***'} />);

    const strongs = container.querySelectorAll('strong');
    expect(strongs[0]?.textContent).toBe('bold with italic inside');
    expect(strongs[0]?.querySelector('em')?.textContent).toBe('italic');
    expect(strongs[1]?.textContent).toBe('2 * 3 = 6');
    expect(strongs[1]?.querySelector('em')).toBeNull();
    expect(strongs[2]?.querySelector('em')?.textContent).toBe('both');
    expect(container.textContent).not.toContain('**');
  });

  it('keeps lists and tables working', () => {
    render(<Markdown text={'- One\n- Two\n\n| Drug | Dose |\n| --- | --- |\n| Zofran | 8 mg |'} />);

    expect(screen.getByRole('list')).toBeTruthy();
    expect(screen.getByRole('table')).toBeTruthy();
    expect(screen.getByText('Zofran')).toBeTruthy();
  });
});
