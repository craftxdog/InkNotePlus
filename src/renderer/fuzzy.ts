// The matching Telescope uses, shared with the notebook and tag menus as in
// Inkdrop v6: exact text scores best, then the letters in order, closer
// together scoring better. Accents and case are ignored.
export function normalized(text: string) {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLocaleLowerCase();
}

export function scoreWord(text: string, word: string) {
  const exact = text.indexOf(word);
  if (exact >= 0) return exact / 100;
  let index = -1;
  let first = -1;
  for (const letter of word) {
    index = text.indexOf(letter, index + 1);
    if (index < 0) return Infinity;
    if (first < 0) first = index;
  }
  return 10 + index - first;
}

// Lower is better; Infinity means no match. Every word must match.
export function fuzzyScore(text: string, query: string) {
  const target = normalized(text);
  return normalized(query)
    .trim()
    .split(/\s+/u)
    .filter(Boolean)
    .reduce((total, word) => total + scoreWord(target, word), 0);
}
