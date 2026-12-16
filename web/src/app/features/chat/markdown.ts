import { Pipe, PipeTransform } from '@angular/core';
import createDOMPurify from 'dompurify';
import hljs from 'highlight.js/lib/core';
import bash from 'highlight.js/lib/languages/bash';
import csharp from 'highlight.js/lib/languages/csharp';
import css from 'highlight.js/lib/languages/css';
import go from 'highlight.js/lib/languages/go';
import java from 'highlight.js/lib/languages/java';
import javascript from 'highlight.js/lib/languages/javascript';
import json from 'highlight.js/lib/languages/json';
import python from 'highlight.js/lib/languages/python';
import sql from 'highlight.js/lib/languages/sql';
import typescript from 'highlight.js/lib/languages/typescript';
import xml from 'highlight.js/lib/languages/xml';
import yaml from 'highlight.js/lib/languages/yaml';
import { Marked } from 'marked';
import { EMOJI } from './emoji';

for (const [name, language] of Object.entries({ bash, csharp, css, go, java, javascript, json, python, sql, typescript, xml, yaml })) {
  hljs.registerLanguage(name, language);
}

const escape = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

const marked = new Marked({
  gfm: true,
  breaks: true,
  extensions: [
    {
      // :smile: style codes. Code spans and blocks are tokenised separately, so they stay literal.
      name: 'emoji',
      level: 'inline',
      start: (src: string) => src.indexOf(':'),
      tokenizer(src: string) {
        const match = /^:([a-z0-9_+-]+):/.exec(src);
        const found = match && EMOJI.get(match[1]);
        return found ? { type: 'emoji', raw: match[0], char: found } : undefined;
      },
      renderer: (token) => token['char'] as string,
    },
  ],
  renderer: {
    // Typed HTML is shown as text, never interpreted.
    html: ({ text }) => escape(text),
    code({ text, lang }) {
      const language = lang?.split(/\s/)[0] ?? '';
      const body = hljs.getLanguage(language) ? hljs.highlight(text, { language }).value : escape(text);
      return `<pre><code class="hljs">${body}</code></pre>`;
    },
  },
});

const purify = createDOMPurify(window);
purify.addHook('afterSanitizeAttributes', (node) => {
  const classes = node.getAttribute('class');
  if (classes && !classes.split(' ').every((c) => c.startsWith('hljs'))) node.removeAttribute('class');
  if (node.tagName === 'A') {
    node.setAttribute('target', '_blank');
    node.setAttribute('rel', 'noopener noreferrer');
    // Someone posted it: the reader is asked before it opens (ExternalLinkGuard).
    node.setAttribute('data-external', '');
  }
});

export function renderMarkdown(text: string): string {
  return purify.sanitize(marked.parse(text, { async: false }), {
    // No images: loading one would tell its host who is reading.
    ALLOWED_TAGS: ['a', 'p', 'br', 'strong', 'em', 'del', 'code', 'pre', 'span', 'blockquote', 'ul', 'ol', 'li', 'hr',
      'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'table', 'thead', 'tbody', 'tr', 'th', 'td'],
    ALLOWED_ATTR: ['href', 'class', 'target', 'rel'],
  });
}

@Pipe({ name: 'markdown' })
export class MarkdownPipe implements PipeTransform {
  transform(text: string): string {
    return renderMarkdown(text);
  }
}
