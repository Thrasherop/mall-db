// The name beside a score. This file is the only place with the rule: the page asks the service for it and builds its question from it.
// Other rules that work just by changing RULE:
//   up to eight letters or digits:   min: 1, max: 8, hint: '1 to 8 letters or digits'
//   no names at all:                 max: 0        (the page then doesn't ask, and tables show the score and the day)
export const RULE = { min: 3, max: 3, letters: 'A-Z0-9', hint: 'Three letters or digits' };

// Not a list of everything bad, only what three letters are most often used for. Compared after 0, 1, 3, 4, 5 and 7 became letters.
const NEVER = ['ASS', 'AZZ', 'CUM', 'COK', 'COC', 'DIK', 'DIC', 'FAG', 'FAP', 'FUC', 'FUK', 'FUX', 'FCK', 'FKU', 'JAP', 'JEW', 'KKK', 'KYS', 'NIG', 'NGA', 'NGR', 'PIS', 'SEX', 'SHT', 'SLT', 'TIT', 'VAG', 'WTF', 'CNT', 'KNT', 'HOE', 'NAZ'];
const plain = (s) => s.replace(/[013457]/g, (c) => ({ 0: 'O', 1: 'I', 3: 'E', 4: 'A', 5: 'S', 7: 'T' })[c]);

/** The name as it is kept, or null if it isn't one. */
export function goodName(v) {
  if (RULE.max === 0) return ''; if (typeof v !== 'string') return null;
  const s = v.trim().toUpperCase(); if (s.length < RULE.min || s.length > RULE.max || !new RegExp(`^[${RULE.letters}]+$`).test(s)) return null;
  const p = plain(s); return NEVER.some((n) => (RULE.max <= 3 ? p === n || s === n : p.includes(n))) ? null : s;
}
