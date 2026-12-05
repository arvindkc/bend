import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { tidy, tidyWindow, titleWords, duplicates } from '../../src/lib/tidy.js';
import { dueForArchive, msUntilArchive } from '../../src/lib/archive.js';
import { score, rank, highlight } from '../../src/lib/search.js';
import { describeMinutes } from '../../src/lib/time.js';

const t = (id, url, title) => ({ id, url, title });

describe('tidy', () => {
  test('groups by site, then by shared title words, leaving singles alone', () => {
    const tabs = [
      t(1, 'https://github.com/a/b/issues', 'Issues · a/b'),
      t(2, 'https://github.com/a/b/pulls', 'Pull requests · a/b'),
      t(3, 'https://www.booking.com/kyoto', 'Hotels in Kyoto'),
      t(4, 'https://www.tripadvisor.com/kyoto-food', 'Best ramen in Kyoto'),
      t(5, 'https://news.example.org/x', 'Something unrelated'),
    ];
    const { groups, ungrouped } = tidy(tabs);
    const names = groups.map((g) => g.name).sort();
    assert.deepEqual(names, ['GitHub', 'Kyoto']);
    assert.deepEqual(ungrouped, [5]);
  });

  test('keeps renamed groups and lets new same-site tabs join existing groups', () => {
    const existing = [{ id: 'g', name: 'My code', key: 'github.com', custom: true, collapsed: false, tabIds: [1, 2] }];
    const tabs = [t(1, 'https://github.com/x', 'x'), t(2, 'https://github.com/y', 'y'), t(3, 'https://github.com/z', 'z')];
    const { groups, changed } = tidy(tabs, existing);
    assert.equal(groups.length, 1);
    assert.equal(groups[0].name, 'My code');
    assert.deepEqual(groups[0].tabIds, [1, 2, 3]);
    assert.equal(changed, true);
  });

  test('reports no change when already tidy', () => {
    const tabs = [t(1, 'https://github.com/x', 'x'), t(2, 'https://github.com/y', 'y')];
    const first = tidy(tabs);
    const second = tidy(tabs, first.groups);
    assert.equal(second.changed, false);
  });

  test('tidyWindow keeps groups and order from other windows in the same Space', () => {
    // Window A already tidied tabs 1 and 2; window B now tidies tabs 3 and 4.
    const existing = [{ id: 'gA', name: 'GitHub', key: 'github.com', custom: false, collapsed: false, tabIds: [1, 2] }];
    const tabsB = [t(3, 'https://github.com/x', 'x'), t(4, 'https://github.com/y', 'y')];
    const { groups, order } = tidyWindow(tabsB, existing, [1, 2, 9]);
    const a = groups.find((g) => g.tabIds.includes(1));
    const b = groups.find((g) => g.tabIds.includes(3));
    assert.deepEqual(a.tabIds, [1, 2]);
    assert.deepEqual(b.tabIds, [3, 4]);
    assert.notEqual(a.id, b.id);
    assert.deepEqual(order, [3, 4, 1, 2, 9]);
  });

  test('titleWords drops stop words, numbers and site names', () => {
    assert.deepEqual(titleWords('The 10 best ramen shops in Kyoto - Tripadvisor', ['tripadvisor']), ['ramen', 'shops', 'kyoto']);
  });

  test('duplicates keeps the first of each URL', () => {
    assert.deepEqual(duplicates([t(1, 'https://a.com/#x', ''), t(2, 'https://a.com/', ''), t(3, 'https://b.com', '')]), [2]);
  });
});

describe('auto-archive', () => {
  const settings = { archiveAfterMinutes: 60 };
  const H = 3600000;
  const base = { windowId: 1, url: 'https://a.com', active: false, audible: false, pinned: false };

  test('archives idle Today tabs only', () => {
    const now = 10 * H;
    const tabs = [
      { ...base, id: 1, lastAccessed: now - 2 * H },
      { ...base, id: 2, lastAccessed: now - 10 * 60000 },
      { ...base, id: 3, lastAccessed: now - 2 * H, active: true },
      { ...base, id: 4, lastAccessed: now - 2 * H, audible: true },
      { ...base, id: 5, lastAccessed: now - 2 * H, pinned: true },
      { ...base, id: 6, lastAccessed: now - 2 * H },
    ];
    const session = { bindings: { saved: 6 }, lastActive: {} };
    assert.deepEqual(dueForArchive({ tabs, session, settings, now }), [1]);
  });

  test('never archives the tab shown in split view beside the active tab', () => {
    const now = 10 * H;
    const tabs = [
      { ...base, id: 1, active: true, splitViewId: 7, lastAccessed: now },
      { ...base, id: 2, splitViewId: 7, lastAccessed: now - 5 * H },
      { ...base, id: 3, splitViewId: 8, lastAccessed: now - 5 * H },
      { ...base, id: 4, splitViewId: -1, lastAccessed: now - 5 * H },
    ];
    assert.deepEqual(dueForArchive({ tabs, session: { bindings: {} }, settings, now }), [3, 4]);
  });

  test('uses the most recent of lastAccessed and tracked activity', () => {
    const now = 10 * H;
    const tabs = [{ ...base, id: 1, lastAccessed: now - 5 * H }];
    assert.deepEqual(dueForArchive({ tabs, session: { bindings: {}, lastActive: { 1: now - 1000 } }, settings, now }), []);
  });

  test('never archives when the period is 0 (Never)', () => {
    const tabs = [{ ...base, id: 1, lastAccessed: 0 + 1 }];
    assert.deepEqual(dueForArchive({ tabs, session: { bindings: {} }, settings: { archiveAfterMinutes: 0 }, now: 100 * H }), []);
    assert.equal(msUntilArchive(tabs[0], { bindings: {} }, { archiveAfterMinutes: 0 }, 0), null);
  });

  test('describeMinutes', () => {
    assert.equal(describeMinutes(1440), '24 hours');
    assert.equal(describeMinutes(90), '90 minutes');
    assert.equal(describeMinutes(2 * 1440), '2 days');
    assert.equal(describeMinutes(0), 'never');
  });
});

describe('search', () => {
  test('prefix and word-start matches outrank scattered ones', () => {
    assert.ok(score('git', 'GitHub') > score('git', 'Digital things'));
    assert.ok(score('gh', 'GitHub Home') > 0);
    assert.equal(score('xyz', 'GitHub'), 0);
  });

  test('rank orders results and applies boosts', () => {
    const items = [{ id: 'a', fields: ['Calendar'] }, { id: 'b', fields: ['Google Calendar'], boost: 50 }, { id: 'c', fields: ['Mail'] }];
    assert.deepEqual(rank('cal', items).map((i) => i.id), ['b', 'a']);
  });

  test('highlight splits the matching run', () => {
    assert.deepEqual(highlight('hub', 'GitHub'), [{ text: 'Git', match: false }, { text: 'Hub', match: true }]);
  });
});
