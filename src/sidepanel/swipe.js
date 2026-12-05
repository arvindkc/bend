// Two-finger sideways swipe between Spaces, Arc-style: the Space follows your fingers, then
// either springs back or carries on into the next Space.
//
// Trackpads report a swipe as a stream of wheel events with deltaX (plus momentum events after
// the fingers lift). A gesture is a run of wheel events with no gap longer than GESTURE_GAP_MS.
// The first few events decide the axis, so vertical scrolling is never hijacked, and after a
// switch the rest of that gesture's momentum is swallowed so one swipe moves exactly one Space.

const GESTURE_GAP_MS = 140;
const AXIS_SLOP = 6;          // px of travel before deciding between scroll and swipe
const COMMIT_FRACTION = 0.28; // of the panel width
const FLICK_SPEED = 1.1;      // px per ms: a quick flick commits even if it's short
const EDGE_RESISTANCE = 0.25; // rubber band when there's no Space in that direction
const REDUCED_THRESHOLD = 90; // reduced motion: plain switch after this much travel, no dragging

export const prefersReducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Attach the swipe to the Space content element.
 * @param {HTMLElement} el            the scrolling Space content (remounted per Space)
 * @param {() => {index:number,count:number}} where  current Space position
 * @param {(delta:number, carry:{offset:number,width:number}) => void} onSwitch
 * @returns {() => void} detach
 */
export function attachSwipe(el, where, onSwitch) {
  const onWheel = (e) => handle(e, el, where, onSwitch);
  el.addEventListener('wheel', onWheel, { passive: false });
  return () => {
    el.removeEventListener('wheel', onWheel);
    if (g.el === el) { clearTimeout(g.timer); g.el = null; }
  };
}

// One gesture at a time. Module-level so a gesture survives the Space content remounting.
const g = {
  axis: null,       // null (deciding) | 'x' | 'y' | 'done' (switched: swallow the rest)
  dx: 0, dy: 0,     // raw travel while deciding
  offset: 0,        // px the content has moved
  last: 0,          // time of the last event
  velocity: 0,      // px/ms, smoothed
  el: null,
  timer: 0,
};

function reset() {
  g.axis = null; g.dx = 0; g.dy = 0; g.offset = 0; g.velocity = 0;
}

function handle(e, el, where, onSwitch) {
  if (e.ctrlKey) return; // pinch-zoom
  const now = performance.now();
  if (now - g.last > GESTURE_GAP_MS && g.axis !== 'x') reset();
  const dt = Math.max(1, now - g.last);
  g.last = now;
  g.el = el;

  // Line/page deltas (mouse wheels with tilt) are rare here; treat them as pixels roughly.
  const scale = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? el.clientWidth : 1;
  const ex = e.deltaX * scale;
  const ey = e.deltaY * scale;

  if (g.axis === 'done') { if (Math.abs(ex) >= Math.abs(ey)) e.preventDefault(); armEnd(el, where, onSwitch); return; }
  if (g.axis === 'y') { armEnd(el, where, onSwitch); return; }

  if (g.axis === null) {
    g.dx += ex; g.dy += ey;
    if (Math.abs(g.dx) < AXIS_SLOP && Math.abs(g.dy) < AXIS_SLOP) { armEnd(el, where, onSwitch); return; }
    g.axis = Math.abs(g.dx) > Math.abs(g.dy) * 1.2 ? 'x' : 'y';
    if (g.axis === 'y') { armEnd(el, where, onSwitch); return; }
  }

  // Horizontal: this gesture is ours.
  e.preventDefault();
  const { index, count } = where();
  const width = el.clientWidth || 300;

  if (prefersReducedMotion()) {
    g.offset -= ex;
    if (Math.abs(g.offset) > REDUCED_THRESHOLD) commit(g.offset < 0 ? 1 : -1, el, index, count, onSwitch, width);
    else armEnd(el, where, onSwitch);
    return;
  }

  g.offset -= ex;
  g.velocity = g.velocity * 0.6 + (-ex / dt) * 0.4;
  const dir = g.offset < 0 ? 1 : -1; // dragging left reveals the next Space
  const hasNeighbor = index + dir >= 0 && index + dir < count;
  const shown = hasNeighbor ? g.offset : g.offset * EDGE_RESISTANCE;
  paint(el, shown, width, hasNeighbor ? index + dir : -1);

  if (hasNeighbor && Math.abs(g.offset) > width * 0.6) { commit(dir, el, index, count, onSwitch, width); return; }
  armEnd(el, where, onSwitch);
}

// When the events stop (fingers lifted and momentum done), decide: next Space or spring back.
function armEnd(el, where, onSwitch) {
  clearTimeout(g.timer);
  g.timer = setTimeout(() => {
    if (g.axis === 'x' && g.el) {
      const { index, count } = where();
      const width = g.el.clientWidth || 300;
      const dir = g.offset < 0 ? 1 : -1;
      const hasNeighbor = index + dir >= 0 && index + dir < count;
      const far = Math.abs(g.offset) > width * COMMIT_FRACTION;
      const flick = Math.abs(g.velocity) > FLICK_SPEED && Math.sign(g.velocity) === Math.sign(g.offset);
      if (hasNeighbor && (far || flick) && !prefersReducedMotion()) {
        commit(dir, g.el, index, count, onSwitch, width);
      } else {
        springBack(g.el);
      }
    }
    reset();
  }, GESTURE_GAP_MS);
}

function commit(dir, el, index, count, onSwitch, width) {
  if (index + dir < 0 || index + dir >= count) { springBack(el); g.axis = 'done'; return; }
  const carry = { offset: g.offset, width };
  g.axis = 'done';
  g.offset = 0;
  clearDots();
  onSwitch(dir, carry);
}

function springBack(el) {
  clearDots();
  if (!el.style.transform) return;
  el.style.transition = 'transform .42s cubic-bezier(.3, 1.35, .5, 1), opacity .3s ease';
  el.style.transform = '';
  el.style.opacity = '';
  el.addEventListener('transitionend', () => { el.style.transition = ''; }, { once: true });
}

function paint(el, offset, width, targetIndex) {
  el.style.transition = 'none';
  el.style.transform = `translateX(${offset.toFixed(1)}px)`;
  el.style.opacity = String(1 - Math.min(0.55, (Math.abs(offset) / width) * 0.8));
  const progress = Math.min(1, Math.abs(offset) / (width * COMMIT_FRACTION));
  const dots = document.querySelectorAll('.space-dot');
  dots.forEach((d, i) => {
    d.classList.toggle('peek', i === targetIndex);
    if (i === targetIndex) d.style.setProperty('--peek', progress.toFixed(2));
  });
}

function clearDots() {
  document.querySelectorAll('.space-dot.peek').forEach((d) => { d.classList.remove('peek'); d.style.removeProperty('--peek'); });
}

/** Entrance for the new Space after a swipe: continue from where the old one left off. */
export function entranceFrom(carry) {
  if (!carry || prefersReducedMotion()) return null;
  // The old content was dragged by carry.offset; the new one slides in from the opposite side.
  const remaining = Math.max(40, carry.width * 0.45 - Math.abs(carry.offset) * 0.3);
  return carry.offset < 0 ? remaining : -remaining;
}
