// Fuzzy matching for the command bar. Pure.

/**
 * Score how well `query` matches `text`. 0 means no match. Higher is better.
 * Contiguous substring matches beat scattered ones; matches at word starts and at the
 * beginning of the text are boosted.
 */
export function score(query, text) {
  if (!query) return 1;
  if (!text) return 0;
  const q = query.toLowerCase();
  const t = text.toLowerCase();
  const at = t.indexOf(q);
  if (at !== -1) {
    let s = 100 + q.length * 4;
    if (at === 0) s += 60;
    else if (/[^a-z0-9]/.test(t[at - 1])) s += 35;
    return s - Math.min(at, 40) * 0.5 - t.length * 0.05;
  }
  // Every query word must appear somewhere ("gh issues" -> "GitHub · Issues").
  const words = q.split(/\s+/).filter(Boolean);
  if (words.length > 1 && words.every((w) => t.includes(w))) return 70 + q.length * 2 - t.length * 0.05;
  // Subsequence match with bonuses for word starts.
  let s = 0;
  let ti = 0;
  let streak = 0;
  for (const ch of q) {
    if (ch === ' ') continue;
    const found = t.indexOf(ch, ti);
    if (found === -1) return 0;
    const wordStart = found === 0 || /[^a-z0-9]/.test(t[found - 1]);
    streak = found === ti ? streak + 1 : 0;
    s += 1 + (wordStart ? 4 : 0) + streak * 2 - Math.min(found - ti, 10) * 0.3;
    ti = found + 1;
  }
  return s > q.length * 1.6 ? 10 + s : 0;
}

export function bestScore(query, fields) {
  let best = 0;
  fields.forEach((f, i) => {
    const s = score(query, f) * (i === 0 ? 1 : 0.8);
    if (s > best) best = s;
  });
  return best;
}

/** Rank items: [{ fields: [title, url, ...], boost?: number, ... }]. */
export function rank(query, items, limit = 50) {
  const q = query.trim();
  return items
    .map((item) => ({ item, s: q ? bestScore(q, item.fields) : 1 }))
    .filter((r) => r.s > 0)
    .map((r) => ({ ...r, s: r.s + (r.item.boost || 0) }))
    .sort((a, b) => b.s - a.s)
    .slice(0, limit)
    .map((r) => r.item);
}

/** Split text into [{text, match}] runs for highlighting. */
export function highlight(query, text) {
  const q = (query || '').trim().toLowerCase();
  if (!q || !text) return [{ text: text || '', match: false }];
  const i = text.toLowerCase().indexOf(q);
  if (i === -1) return [{ text, match: false }];
  return [
    { text: text.slice(0, i), match: false },
    { text: text.slice(i, i + q.length), match: true },
    { text: text.slice(i + q.length), match: false },
  ].filter((r) => r.text);
}
