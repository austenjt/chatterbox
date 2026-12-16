import { describe, expect, it } from 'vitest';
import { draftLinks, linksIn, toggleLink } from './links';
import { renderMarkdown } from './markdown';

describe('draft links', () => {
  it('finds bare links, not code or [label](address) links', () => {
    const text = 'see https://a.example/x, `https://code.example` and [b](https://b.example)';
    expect(draftLinks(text).map((l) => l.url)).toEqual(['https://a.example/x']);
  });

  it('turns a link into plain text and back', () => {
    const text = 'go to https://a.example/x now';
    const [link] = draftLinks(text);
    const plain = toggleLink(text, link);
    expect(plain).toBe('go to https\\://a.example/x now');
    const [again] = draftLinks(plain);
    expect(again).toMatchObject({ url: 'https://a.example/x', plain: true });
    expect(toggleLink(plain, again)).toBe(text);
  });

  it('shows a plain link as text, with no link and no preview', () => {
    const html = renderMarkdown('go to https\\://a.example/x now');
    expect(html).toContain('https://a.example/x');
    expect(html).not.toContain('<a');
    expect(linksIn('https\\://a.example/x')).toEqual([]);
  });

  it('marks posted links so the reader is asked before they open', () => {
    expect(renderMarkdown('https://a.example')).toContain('data-external');
  });
});
