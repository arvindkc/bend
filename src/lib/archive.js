// Which Today tabs are due to be archived. Pure.

import { MINUTE } from './time.js';
import { isBlankUrl } from './url.js';

export function lastUsed(tab, session) {
  return Math.max(tab.lastAccessed || 0, session.lastActive?.[tab.id] || 0);
}

/**
 * Returns the Today tabs that have been idle for longer than the archive period.
 * Never archives: saved (favorite/pinned) tabs, the active tab of any window, tabs playing audio,
 * Chrome-pinned tabs, or anything when the period is set to "never".
 */
export function dueForArchive({ tabs, session, settings, now }) {
  const minutes = settings.archiveAfterMinutes;
  if (!minutes || minutes <= 0) return [];
  const limit = minutes * MINUTE;
  const bound = new Set(Object.values(session.bindings || {}));
  // A tab showing in split view beside the active tab is on screen, so it counts as in use.
  const visibleSplits = new Set(tabs.filter((t) => t.active && typeof t.splitViewId === 'number' && t.splitViewId !== -1).map((t) => t.splitViewId));
  return tabs.filter((t) => {
    if (bound.has(t.id) || t.active || t.audible || t.pinned) return false;
    if (visibleSplits.has(t.splitViewId)) return false;
    const used = lastUsed(t, session);
    if (!used) return false;
    // Blank new-tab pages are archived on the same clock; they are just not recorded.
    return now - used >= limit || (isBlankUrl(t.url) && now - used >= Math.min(limit, 60 * MINUTE));
  }).map((t) => t.id);
}

/** Milliseconds until a tab archives, or null if it never will. */
export function msUntilArchive(tab, session, settings, now) {
  const minutes = settings.archiveAfterMinutes;
  if (!minutes) return null;
  const used = lastUsed(tab, session);
  if (!used) return null;
  return used + minutes * MINUTE - now;
}
