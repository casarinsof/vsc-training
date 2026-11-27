function normalize(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

export function exerciseSearchTokens(query: string): string[] {
  const out: string[] = [];
  for (const t of normalize(query).split(/\s+/)) {
    if (t && !out.includes(t)) out.push(t);
  }
  return out;
}

export function matchesExerciseQuery(title: string, query: string): boolean {
  const tokens = exerciseSearchTokens(query);
  if (tokens.length === 0) return false;
  const t = normalize(title);
  return tokens.every((tok) => t.includes(tok));
}
