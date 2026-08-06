export function parsePgnTokens(pgn: string): string[] {
  const body = pgn.split(/\n\s*\n/);
  const movesPart = body.length > 1 ? body[1] : body[0];

  return movesPart
    .replace(/\d+\./g, '')
    .replace(/\{[^}]*\}/g, '')
    .split(/\s+/)
    .filter((m) => m.length > 0 && !m.startsWith('('))
    .filter((m) => !['1-0', '0-1', '1/2-1/2', '*'].includes(m));
}
