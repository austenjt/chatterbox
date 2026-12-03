/** Web addresses written in a message, ignoring code. Mirrors the server's rule for previews. */
export function linksIn(text: string): string[] {
  const prose = text.replace(/```[\s\S]*?(```|$)/g, ' ').replace(/`[^`\n]*`/g, ' ');
  return [...prose.matchAll(/https?:\/\/[^\s<>()"'\]]+/g)].map((m) => m[0].replace(/[.,;:!?*_~]+$/, ''));
}
