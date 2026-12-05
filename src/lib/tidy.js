// Tidy: turn a messy Today list into a few named groups, entirely on-device.
//
// 1. Groups the user renamed (custom) are kept as they are.
// 2. Existing groups pick up new tabs from the same site.
// 3. Remaining tabs from the same site (2+) become a group named after the site.
// 4. Leftover single tabs are clustered by shared, meaningful title words
//    ("Kyoto hotels" + "Kyoto ramen guide" -> "Kyoto").
// 5. Anything that still stands alone stays ungrouped at the top.

import { siteKey, siteName, hostname } from './url.js';
import { uid } from './state.js';

const STOP = new Set(('a an and are as at be but by for from has have how i in is it its of on or our that the this to was what when where which who why will with you your vs via new not can all any into more most about after before just than then there these they them we us me my do does did get got make made use using used one two three page home welcome official online free best top guide review reviews news blog post posts article watch video videos search results result login www com org net http https html sign log dashboard untitled tab tabs').split(' '));

export function titleWords(title, exclude = []) {
  // A "title" that is really just a URL or host name says nothing about the topic.
  if (/^(https?:\/\/)?[\w-]+(\.[\w-]+)+(\/\S*)?$/i.test((title || '').trim())) return [];
  const ex = new Set(exclude.map((w) => w.toLowerCase()));
  const words = (title || '')
    .toLowerCase()
    .replace(/[’']s\b/g, '')
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length >= 3 && !STOP.has(w) && !ex.has(w) && !/^\d+$/.test(w));
  return [...new Set(words)];
}

function cap(word) {
  return word.charAt(0).toUpperCase() + word.slice(1);
}

/**
 * @param {{id:number,url:string,title:string}[]} tabs   Today tabs in display order
 * @param {{id,name,key,custom,collapsed,tabIds:number[]}[]} existing  current groups
 * @param {{minGroupSize?:number}} options
 * @returns {{groups: object[], ungrouped: number[], changed: boolean}}
 */
export function tidy(tabs, existing = [], { minGroupSize = 2 } = {}) {
  const live = new Map(tabs.map((t) => [t.id, t]));
  const groups = existing
    .map((g) => ({ ...g, tabIds: g.tabIds.filter((id) => live.has(id)) }))
    .filter((g) => g.tabIds.length || g.custom);
  const grouped = new Set(groups.flatMap((g) => g.tabIds));
  let pool = tabs.filter((t) => !grouped.has(t.id));

  // 2. Join existing groups by site.
  pool = pool.filter((t) => {
    const key = siteKey(t.url);
    const match = groups.find((g) => g.key === key);
    if (match) { match.tabIds.push(t.id); return false; }
    return true;
  });

  // 3. Same-site groups.
  const bySite = new Map();
  for (const t of pool) {
    const key = siteKey(t.url) || 'other';
    if (!bySite.has(key)) bySite.set(key, []);
    bySite.get(key).push(t);
  }
  const singles = [];
  for (const [key, list] of bySite) {
    if (list.length >= minGroupSize) {
      groups.push({ id: uid(), name: siteName(key), key, custom: false, collapsed: false, tabIds: list.map((t) => t.id) });
    } else singles.push(...list);
  }

  // 4. Cluster singles by shared title words.
  const words = new Map(singles.map((t) => {
    const host = hostname(t.url).split('.');
    return [t.id, titleWords(t.title, [...host, siteName(t.url)])];
  }));
  const remaining = new Set(singles.map((t) => t.id));
  for (;;) {
    const counts = new Map();
    for (const id of remaining) for (const w of words.get(id)) counts.set(w, (counts.get(w) || 0) + 1);
    let best = null;
    for (const [w, n] of counts) if (n >= minGroupSize && (!best || n > best[1] || (n === best[1] && w.length > best[0].length))) best = [w, n];
    if (!best) break;
    const members = [...remaining].filter((id) => words.get(id).includes(best[0]));
    const key = `topic:${best[0]}`;
    const existingTopic = groups.find((g) => g.key === key);
    if (existingTopic) existingTopic.tabIds.push(...members);
    else groups.push({ id: uid(), name: cap(best[0]), key, custom: false, collapsed: false, tabIds: members });
    for (const id of members) remaining.delete(id);
  }

  // Keep tabs within each group in Today order, and order groups by their first tab.
  const rank = new Map(tabs.map((t, i) => [t.id, i]));
  for (const g of groups) g.tabIds.sort((a, b) => rank.get(a) - rank.get(b));
  const kept = groups.filter((g) => g.tabIds.length || g.custom);
  kept.sort((a, b) => (b.tabIds.length - a.tabIds.length) || ((rank.get(a.tabIds[0]) ?? 0) - (rank.get(b.tabIds[0]) ?? 0)));
  const ungrouped = tabs.filter((t) => remaining.has(t.id)).map((t) => t.id);
  const before = JSON.stringify(existing.map((g) => [g.key, g.tabIds]));
  const after = JSON.stringify(kept.map((g) => [g.key, g.tabIds]));
  return { groups: kept, ungrouped, changed: before !== after };
}

/**
 * Tidy one window's Today tabs for a Space without disturbing groups and ordering that belong to
 * the Space's tabs in other windows (groups and order are stored per Space).
 * @param {object[]} tabs        this window's Today tabs, in display order
 * @param {object[]} existing    the Space's current groups (all windows)
 * @param {number[]} order       the Space's current Today order (all windows)
 */
export function tidyWindow(tabs, existing = [], order = []) {
  const mineIds = new Set(tabs.map((t) => t.id));
  const mine = existing.map((g) => ({ ...g, tabIds: g.tabIds.filter((id) => mineIds.has(id)) })).filter((g) => g.tabIds.length || g.custom);
  const others = existing.map((g) => ({ ...g, tabIds: g.tabIds.filter((id) => !mineIds.has(id)) })).filter((g) => g.tabIds.length);
  const { groups, ungrouped, changed } = tidy(tabs, mine);
  // A group spanning two windows is split; the other window's half keeps its own id.
  const used = new Set(groups.map((g) => g.id));
  const kept = others.map((g) => (used.has(g.id) ? { ...g, id: uid() } : g));
  const otherOrder = order.filter((id) => !mineIds.has(id));
  return {
    groups: [...groups, ...kept],
    mineGroups: groups,
    order: [...ungrouped, ...groups.flatMap((g) => g.tabIds), ...otherOrder],
    changed,
  };
}

/** Find exact duplicate tabs (same URL); keeps the first (most recent in Today order). */
export function duplicates(tabs) {
  const seen = new Map();
  const dupes = [];
  for (const t of tabs) {
    const key = (t.url || '').replace(/#.*$/, '');
    if (!key) continue;
    if (seen.has(key)) dupes.push(t.id);
    else seen.set(key, t.id);
  }
  return dupes;
}
