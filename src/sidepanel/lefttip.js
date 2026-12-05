// First-run tip: move the side panel to the left.
//
// Chrome alone decides which side the side panel is on (Settings > Appearance > Side panel), and
// extensions cannot change it. So the best Bend can do is notice where it is and make the switch
// one click away. Chrome 140+ tells us the side (sidePanel.getLayout); on older versions the tip
// is shown once with the same steps.
import { html, useEffect, useState } from '../vendor/preact-htm.js';
import { Icon } from './icons.js';
import { send, getToggleShortcut } from './store.js';

export const CHROME_APPEARANCE_URL = 'chrome://settings/appearance';

async function readSide() {
  try {
    const layout = await chrome.sidePanel?.getLayout?.();
    return layout?.side === 'left' || layout?.side === 'right' ? layout.side : 'unknown';
  } catch {
    return 'unknown';
  }
}

/** Current side of the panel: 'loading' | 'left' | 'right' | 'unknown'. Re-read when it may change. */
export function usePanelSide() {
  const [side, setSide] = useState('loading');
  useEffect(() => {
    let live = true;
    const check = () => readSide().then((s) => live && setSide(s));
    check();
    window.addEventListener('focus', check);
    document.addEventListener('visibilitychange', check);
    const timer = setInterval(check, 4000);
    return () => {
      live = false;
      window.removeEventListener('focus', check);
      document.removeEventListener('visibilitychange', check);
      clearInterval(timer);
    };
  }, []);
  return side;
}

const dismiss = () => send({ type: 'updateSettings', patch: { sideHintDismissed: true } });

export function LeftTip({ side, dismissed }) {
  const [wasRight, setWasRight] = useState(false);
  const [celebrate, setCelebrate] = useState(false);

  useEffect(() => {
    if (side === 'right') setWasRight(true);
    if (side === 'left' && !dismissed) {
      // Moved while the tip was up: say so briefly. Already on the left: never show it.
      if (wasRight) {
        setCelebrate(true);
        const t = setTimeout(() => { setCelebrate(false); dismiss(); }, 2600);
        return () => clearTimeout(t);
      }
      dismiss();
    }
  }, [side, dismissed]);

  if (celebrate) {
    return html`<div class="left-tip done" role="status">
      <span class="left-tip-check"><${Icon} name="check" size=${16} /></span>
      <strong>Bend is on the left. You're all set.</strong>
    </div>`;
  }
  if (dismissed || (side !== 'right' && side !== 'unknown')) return null;

  return html`<section class="left-tip" role="dialog" aria-labelledby="left-tip-title">
    <div class="left-tip-art" aria-hidden="true">
      <div class="mini-window">
        <div class="mini-bar"><i></i><i></i><i></i></div>
        <div class="mini-body"><div class="mini-panel"></div><div class="mini-page"><b></b><b></b><b></b></div></div>
      </div>
    </div>
    <div class="left-tip-text">
      <h2 id="left-tip-title">Put Bend on the left</h2>
      <p>Chrome puts side panels on the right until you change one setting. Extensions can't change it for you.</p>
      <ol>
        <li><span>Open Chrome's <b>Appearance</b> settings</span></li>
        <li><span>Find <b>Side panel</b></span></li>
        <li><span>Choose <b>Show on left</b></span></li>
      </ol>
    </div>
    <div class="left-tip-actions">
      <button class="btn primary" onClick=${() => chrome.tabs.create({ url: CHROME_APPEARANCE_URL })}>
        <${Icon} name="panelLeft" size=${15} /> Open Chrome settings
      </button>
      <button class="text-btn" onClick=${dismiss}>${side === 'unknown' ? 'Done' : 'Not now'}</button>
    </div>
  </section>`;
}

// Second first-run tip, once Bend is settled on a side: how to hide and bring it back.
export const CAN_HIDE_FROM_SHORTCUT = typeof chrome.sidePanel?.close === 'function' && !!chrome.sidePanel?.onClosed;

export function ToggleTip({ show }) {
  const [keys, setKeys] = useState('');
  useEffect(() => { getToggleShortcut().then(setKeys); }, []);
  if (!show) return null;
  const done = () => send({ type: 'updateSettings', patch: { toggleHintDismissed: true } });
  return html`<section class="toggle-tip" role="note">
    <span class="toggle-tip-icon" aria-hidden="true"><${Icon} name="panelLeft" size=${16} /></span>
    <p>
      Hide Bend with the sidebar button just below${CAN_HIDE_FROM_SHORTCUT ? ', or the Bend icon in the toolbar' : ''}.
      ${keys
        ? html` <b class="kbd-inline">${keys}</b> ${CAN_HIDE_FROM_SHORTCUT ? 'shows and hides it' : 'brings it back'} from anywhere.`
        : html` Set a shortcut to bring it back at <a href="#" onClick=${(e) => { e.preventDefault(); chrome.tabs.create({ url: 'chrome://extensions/shortcuts' }); }}>Chrome shortcuts</a>.`}
    </p>
    <button class="text-btn" onClick=${done}>Got it</button>
  </section>`;
}
