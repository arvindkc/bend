// Drag and drop for the sidebar, on top of native HTML5 DnD (so tabs can also be dragged out
// into a page or another app as links).
import { useEffect, useState } from '../vendor/preact-htm.js';

const MIME = 'application/x-bend';
let current = null; // { kind: 'node'|'tab', id, url }
let indicator = { key: null, pos: null };
const subs = new Set();

function setIndicator(next) {
  if (next.key === indicator.key && next.pos === indicator.pos) return;
  indicator = next;
  for (const fn of subs) fn(indicator);
}

export function useIndicator() {
  const [state, set] = useState(indicator);
  useEffect(() => {
    subs.add(set);
    set(indicator);
    return () => subs.delete(set);
  }, []);
  return state;
}

export function isDragging() {
  return current !== null;
}

/** Props for a draggable row. */
export function draggable(payload, { onStart } = {}) {
  return {
    draggable: true,
    onDragStart: (e) => {
      current = payload;
      e.dataTransfer.effectAllowed = 'copyMove';
      e.dataTransfer.setData(MIME, JSON.stringify(payload));
      if (payload.url) {
        e.dataTransfer.setData('text/uri-list', payload.url);
        e.dataTransfer.setData('text/plain', payload.url);
      }
      document.body.classList.add('is-dragging');
      onStart?.();
    },
    onDragEnd: () => {
      current = null;
      setIndicator({ key: null, pos: null });
      document.body.classList.remove('is-dragging');
    },
  };
}

function positionFor(mode, e) {
  const r = e.currentTarget.getBoundingClientRect();
  if (mode === 'zone') return 'inside';
  if (mode === 'grid') return e.clientX - r.left < r.width / 2 ? 'before' : 'after';
  const y = (e.clientY - r.top) / r.height;
  if (mode === 'folder') return y < 0.28 ? 'before' : y > 0.72 ? 'after' : 'inside';
  return y < 0.5 ? 'before' : 'after';
}

/**
 * Props for a drop target.
 * @param key     unique key, used to draw the indicator on this element
 * @param mode    'list' | 'folder' | 'grid' | 'zone'
 * @param onDrop  (payload, pos) => void ; payload may be { kind:'url', url, title } for external links
 * @param accepts optional (payload, pos) => boolean
 */
export function dropTarget(key, mode, onDrop, accepts) {
  const resolve = (e) => {
    let payload = current;
    if (!payload) {
      const types = Array.from(e.dataTransfer?.types || []);
      if (types.includes('text/uri-list')) payload = { kind: 'url' };
      else return null;
    }
    const pos = positionFor(mode, e);
    if (accepts && !accepts(payload, pos)) return null;
    return { payload, pos };
  };
  return {
    onDragOver: (e) => {
      const r = resolve(e);
      if (!r) return;
      e.preventDefault();
      e.stopPropagation();
      e.dataTransfer.dropEffect = current ? 'move' : 'copy';
      setIndicator({ key, pos: r.pos });
    },
    onDragLeave: (e) => {
      if (!e.currentTarget.contains(e.relatedTarget) && indicator.key === key) setIndicator({ key: null, pos: null });
    },
    onDrop: (e) => {
      const r = resolve(e);
      if (!r) return;
      e.preventDefault();
      e.stopPropagation();
      let payload = r.payload;
      if (payload.kind === 'url') {
        const url = (e.dataTransfer.getData('text/uri-list') || '').split('\n').find((l) => l && !l.startsWith('#'));
        if (!url) return;
        payload = { kind: 'url', url: url.trim(), title: e.dataTransfer.getData('text/plain') || url };
      }
      setIndicator({ key: null, pos: null });
      document.body.classList.remove('is-dragging');
      current = null;
      onDrop(payload, r.pos);
    },
  };
}

export function indicatorClass(ind, key) {
  return ind.key === key ? `drop-${ind.pos}` : '';
}
