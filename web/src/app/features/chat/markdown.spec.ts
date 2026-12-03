import { describe, expect, it } from 'vitest';
import { renderMarkdown } from './markdown';

describe('renderMarkdown', () => {
  it('renders formatting and highlights code', () => {
    expect(renderMarkdown('**bold**')).toContain('<strong>bold</strong>');
    expect(renderMarkdown('```js\nconst a = 1;\n```')).toContain('hljs-keyword');
  });

  it('never lets message text become active content', () => {
    const html = renderMarkdown('<img src=x onerror=alert(1)> [x](javascript:alert(1)) ![y](https://e.example/p.png)');
    const dom = new DOMParser().parseFromString(html, 'text/html');
    expect(dom.querySelector('img, script')).toBeNull();
    expect(dom.querySelector('a')?.getAttribute('href') ?? '').not.toContain('javascript:');
  });

  it('opens links safely in a new tab', () => {
    expect(renderMarkdown('https://example.com')).toContain('rel="noopener noreferrer"');
  });
});
