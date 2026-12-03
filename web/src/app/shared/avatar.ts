/** A stable colour for a person or room, dark enough for white lettering in every scheme. */
export function avatarColor(id: string): string {
  let hash = 0;
  for (const c of id) hash = (hash * 31 + c.charCodeAt(0)) >>> 0;
  return `hsl(${hash % 360} 48% 38%)`;
}
