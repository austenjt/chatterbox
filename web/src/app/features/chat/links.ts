/** Web addresses written in a message, ignoring code. Mirrors the server's rule for previews. */
export function linksIn(text: string): string[] {
  const prose = text.replace(/```[\s\S]*?(```|$)/g, ' ').replace(/`[^`\n]*`/g, ' ');
  return [...prose.matchAll(/https?:\/\/[^\s<>()"'\]]+/g)].map((m) => m[0].replace(/[.,;:!?*_~]+$/, ''));
}

/** A bare web address in a draft, and whether the writer has turned it into plain text. */
export interface DraftLink {
  /** Where the address starts in the draft. */
  start: number;
  /** Just after the scheme, where the backslash that keeps it plain goes. */
  schemeEnd: number;
  url: string;
  plain: boolean;
}

/**
 * Bare addresses in a draft, outside code and outside [label](address) links.
 * A plain one is written "https\://…": Markdown shows it without the backslash and does not link it,
 * and neither the previews nor linksIn see it as a link.
 */
export function draftLinks(text: string): DraftLink[] {
  const blank = (m: string) => ' '.repeat(m.length);
  const prose = text.replace(/```[\s\S]*?(```|$)/g, blank).replace(/`[^`\n]*`/g, blank);
  return [...prose.matchAll(/https?(\\?):\/\/[^\s<>()"'\]]+/g)]
    .filter((m) => !prose.slice(0, m.index).endsWith(']('))
    .map((m) => {
      const raw = m[0].replace(/[.,;:!?*_~]+$/, '');
      const plain = m[1] === '\\';
      const schemeEnd = m.index + raw.indexOf(plain ? '\\' : ':');
      return { start: m.index, schemeEnd, url: raw.replace('\\', ''), plain };
    })
    .filter((l) => l.url.length > l.url.indexOf('://') + 3);
}

/** The draft with this link switched between a link and plain text. */
export function toggleLink(text: string, link: DraftLink): string {
  return link.plain
    ? text.slice(0, link.schemeEnd) + text.slice(link.schemeEnd + 1)
    : text.slice(0, link.schemeEnd) + '\\' + text.slice(link.schemeEnd);
}
