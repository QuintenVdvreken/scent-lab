const MAX = 60;

/** Een werktitel uit je eigen tekst: de eerste regel, ingekort op een heel woord. Leeg als er geen tekst is. */
export function ideaName(text: string): string {
  const line = text.split('\n').map((l) => l.trim()).find(Boolean) ?? '';
  if (line.length <= MAX) return line;
  const cut = line.slice(0, MAX - 1);
  const space = cut.lastIndexOf(' ');
  return `${(space > 0 ? cut.slice(0, space) : cut).trimEnd()}…`;
}
