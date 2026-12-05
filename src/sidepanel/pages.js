// Full-panel pages: Archive and Settings. Plus the Space editor.
import { html, useEffect, useMemo, useState } from '../vendor/preact-htm.js';
import { Icon } from './icons.js';
import { Favicon, MOD } from './ui.js';
import { send, getSnapshot, showToast } from './store.js';
import { ARCHIVE_PRESETS, describeMinutes, dayBucket, shortAgo } from '../lib/time.js';
import { rank } from '../lib/search.js';
import { displayUrl, hostname } from '../lib/url.js';
import { SPACE_COLORS, SPACE_ICONS } from '../lib/state.js';

function PageHeader({ title, onBack, children }) {
  return html`<header class="page-header">
    <button class="icon-btn" onClick=${onBack} aria-label="Back" title="Back (Esc)"><${Icon} name="back" size=${18} /></button>
    <h1>${title}</h1>
    <span class="grow"></span>
    ${children}
  </header>`;
}

// ---------------------------------------------------------------------------------------------
// Archive

export function ArchivePage({ local, onBack }) {
  const [q, setQ] = useState('');
  const spaces = new Map(local.spaces.map((s) => [s.id, s]));
  const list = useMemo(() => {
    const items = local.archive.map((e) => ({ ...e, fields: [e.title, displayUrl(e.url)] }));
    return q.trim() ? rank(q, items, 300) : items;
  }, [local.archive, q]);
  const now = Date.now();
  let bucket = null;
  const retention = local.settings.archiveRetentionDays;
  return html`<div class="page">
    <${PageHeader} title="Archive" onBack=${onBack}>
      ${local.archive.length > 0 && html`<button class="text-btn danger" onClick=${() => send({ type: 'clearArchive' })}>Clear all</button>`}
    <//>
    <div class="page-search">
      <${Icon} name="search" size=${15} />
      <input placeholder="Search archived tabs" value=${q} onInput=${(e) => setQ(e.currentTarget.value)} autofocus
        onKeyDown=${(e) => { if (e.key === 'Escape') { e.stopPropagation(); if (q) setQ(''); else onBack(); } }} />
    </div>
    <p class="page-note">Tabs you close from Bend, clear, or that archive after ${describeMinutes(local.settings.archiveAfterMinutes)} of inactivity.
      ${retention ? ` Kept for ${retention} days.` : ' Kept until you clear them.'}</p>
    ${!list.length && html`<div class="empty-state"><${Icon} name="archive" size=${28} /><p>${q ? 'No archived tabs match.' : 'Nothing archived yet.'}</p></div>`}
    <ul class="archive-list">
      ${list.map((e) => {
        const b = q ? null : dayBucket(e.archivedAt, now);
        const head = b && b !== bucket ? html`<li class="bucket">${b}</li>` : null;
        if (b) bucket = b;
        const space = spaces.get(e.spaceId);
        return html`${head}<li key=${e.id} class="row archive-row" tabindex="0" title=${`${e.title}\n${e.url}`}
          onClick=${() => send({ type: 'restoreArchived', id: e.id })}
          onKeyDown=${(ev) => { if (ev.key === 'Enter') send({ type: 'restoreArchived', id: e.id }); if (ev.key === 'Delete' || ev.key === 'Backspace') send({ type: 'deleteArchived', id: e.id }); }}>
          <span class="row-icon"><${Favicon} url=${e.url} size=${16} /></span>
          <span class="archive-text"><span class="label">${e.title}</span><span class="sub">${hostname(e.url)}${space && local.spaces.length > 1 ? ` · ${space.icon} ${space.name}` : ''}</span></span>
          <span class="countdown always">${shortAgo(e.archivedAt, now)}</span>
          <button class="row-action" title="Remove from archive" aria-label="Remove from archive" onClick=${(ev) => { ev.stopPropagation(); send({ type: 'deleteArchived', id: e.id }); }}>
            <${Icon} name="trash" size=${13} /></button>
        </li>`;
      })}
    </ul>
  </div>`;
}

// ---------------------------------------------------------------------------------------------
// Settings

function Field({ label, hint, children }) {
  return html`<label class="field"><span class="field-text"><span class="field-label">${label}</span>${hint && html`<span class="field-hint">${hint}</span>`}</span>${children}</label>`;
}

function Toggle({ checked, onChange, label }) {
  return html`<input type="checkbox" role="switch" class="switch" checked=${checked} aria-label=${label} onChange=${(e) => onChange(e.currentTarget.checked)} />`;
}

export function SettingsPage({ local, onBack, panelSide }) {
  const s = local.settings;
  const set = (patch) => send({ type: 'updateSettings', patch });
  const isPreset = ARCHIVE_PRESETS.some((p) => p.minutes === s.archiveAfterMinutes);
  const [custom, setCustom] = useState(!isPreset);
  const [aiStatus, setAiStatus] = useState('checking');
  const [hasHistory, setHasHistory] = useState(false);

  useEffect(() => {
    const LM = globalThis.LanguageModel;
    if (!LM) setAiStatus('unavailable');
    else LM.availability().then(setAiStatus).catch(() => setAiStatus('unavailable'));
    chrome.permissions.contains({ permissions: ['history'] }).then(setHasHistory);
  }, []);

  const toggleHistory = async (on) => {
    if (on) {
      const granted = await chrome.permissions.request({ permissions: ['history'] }).catch(() => false);
      setHasHistory(granted);
      set({ searchHistory: granted });
    } else {
      await chrome.permissions.remove({ permissions: ['history'] }).catch(() => {});
      setHasHistory(false);
      set({ searchHistory: false });
    }
  };

  const exportData = () => {
    const { local: data } = getSnapshot();
    const blob = new Blob([JSON.stringify({ app: 'bend', exportedAt: new Date().toISOString(), data }, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `bend-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  const importData = () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'application/json,.json';
    input.onchange = async () => {
      try {
        const parsed = JSON.parse(await input.files[0].text());
        const data = parsed?.app === 'bend' ? parsed.data : parsed;
        if (!data || !Array.isArray(data.spaces)) throw new Error('not a Bend backup');
        send({ type: 'importData', data });
      } catch (err) {
        showToast({ text: `Couldn't import: ${err.message}` });
      }
    };
    input.click();
  };

  const aiText = { available: 'Ready on this device', downloadable: 'Chrome can download the on-device model', downloading: 'Downloading the on-device model', unavailable: 'Not available in this Chrome', checking: 'Checking…' }[aiStatus] || aiStatus;

  return html`<div class="page settings">
    <${PageHeader} title="Settings" onBack=${onBack} />

    <h2>Today tabs</h2>
    <${Field} label="Archive tabs after" hint="Inactive Today tabs close quietly and go to the Archive. Pinned, favorites, the current tab and tabs playing sound are never archived.">
      <select value=${custom ? 'custom' : String(s.archiveAfterMinutes)} onChange=${(e) => {
        const v = e.currentTarget.value;
        if (v === 'custom') { setCustom(true); return; }
        setCustom(false);
        set({ archiveAfterMinutes: Number(v) });
      }}>
        ${ARCHIVE_PRESETS.map((p) => html`<option value=${String(p.minutes)}>${p.label}</option>`)}
        <option value="custom">Custom…</option>
      </select>
    <//>
    ${custom && html`<${Field} label="Custom period" hint="In hours. Decimals work, e.g. 0.5 for 30 minutes.">
      <input class="num" type="number" min="0.25" step="0.25" value=${+(s.archiveAfterMinutes / 60).toFixed(2)}
        onChange=${(e) => { const h = Number(e.currentTarget.value); if (h > 0) set({ archiveAfterMinutes: Math.round(h * 60) }); }} />
    <//>`}
    <${Field} label="Show time left" hint="Show when each Today tab will archive.">
      <${Toggle} label="Show time left" checked=${s.showArchiveCountdown} onChange=${(v) => set({ showArchiveCountdown: v })} />
    <//>
    <${Field} label="New tabs at the top" hint="Off puts new tabs at the bottom of Today.">
      <${Toggle} label="New tabs at the top" checked=${s.newTabsOnTop} onChange=${(v) => set({ newTabsOnTop: v })} />
    <//>

    <h2>Archive</h2>
    <${Field} label="Keep archived tabs for">
      <select value=${String(s.archiveRetentionDays)} onChange=${(e) => set({ archiveRetentionDays: Number(e.currentTarget.value) })}>
        ${[[7, '7 days'], [30, '30 days'], [90, '90 days'], [365, '1 year'], [0, 'Forever']].map(([v, l]) => html`<option value=${String(v)}>${l}</option>`)}
      </select>
    <//>

    <h2>Tidy</h2>
    <${Field} label="Mirror groups as Chrome tab groups" hint="Also groups and labels the tabs in Chrome's top tab strip.">
      <${Toggle} label="Mirror groups" checked=${s.tidyMirrorTabGroups} onChange=${(v) => set({ tidyMirrorTabGroups: v })} />
    <//>
    <${Field} label="Name groups with on-device AI" hint=${`Uses Chrome's built-in model, so nothing leaves your computer. ${aiText}.`}>
      <${Toggle} label="On-device AI" checked=${s.tidyUseOnDeviceAI} onChange=${(v) => set({ tidyUseOnDeviceAI: v })} />
    <//>

    <h2>Command bar</h2>
    <${Field} label="Include browsing history" hint="Asks Chrome for history access. Results stay on your device.">
      <${Toggle} label="Include history" checked=${s.searchHistory && hasHistory} onChange=${toggleHistory} />
    <//>

    <h2>Appearance</h2>
    <${Field} label="Theme">
      <select value=${s.theme} onChange=${(e) => set({ theme: e.currentTarget.value })}>
        <option value="system">Match system</option><option value="light">Light</option><option value="dark">Dark</option>
      </select>
    <//>
    <div class="callout">
      <${Icon} name="panelLeft" size=${18} />
      <div>
        <strong>Put Bend on the left</strong>
        <p>Chrome decides which side the side panel opens on${panelSide ? html` (currently: <b>${panelSide}</b>)` : ''}. Go to Chrome Settings → Appearance → Side panel → <b>Show on left</b>.</p>
        <button class="text-btn" onClick=${() => chrome.tabs.create({ url: 'chrome://settings/appearance' })}>Open Chrome appearance settings</button>
      </div>
    </div>

    <h2>Keyboard</h2>
    <ul class="shortcuts">
      <li><span>Command bar (in Bend)</span><span class="kbd"><kbd>${MOD}</kbd><kbd>K</kbd></span></li>
      <li><span>Switch space</span><span class="kbd"><kbd>${MOD}</kbd><kbd>1–9</kbd></span></li>
      <li><span>Rename selected</span><span class="kbd"><kbd>F2</kbd></span></li>
      <li><span>Move through the list</span><span class="kbd"><kbd>↑</kbd><kbd>↓</kbd></span></li>
      <li><span>Open / close Bend</span><span class="kbd"><kbd>Alt</kbd><kbd>Shift</kbd><kbd>B</kbd></span></li>
      <li><span>Command bar (anywhere)</span><span class="kbd"><kbd>Alt</kbd><kbd>Shift</kbd><kbd>K</kbd></span></li>
      <li><span>Pin / unpin current tab</span><span class="kbd"><kbd>Alt</kbd><kbd>Shift</kbd><kbd>D</kbd></span></li>
      <li><span>Tidy Today</span><span class="kbd"><kbd>Alt</kbd><kbd>Shift</kbd><kbd>T</kbd></span></li>
    </ul>
    <button class="text-btn" onClick=${() => chrome.tabs.create({ url: 'chrome://extensions/shortcuts' })}>Change global shortcuts</button>

    <h2>Your data</h2>
    <p class="page-note">Everything stays in this browser. Nothing is sent anywhere.</p>
    <div class="btn-row">
      <button class="btn" onClick=${exportData}><${Icon} name="download" size=${14} /> Export backup</button>
      <button class="btn" onClick=${importData}><${Icon} name="upload" size=${14} /> Import backup</button>
    </div>
    <p class="about">Bend ${chrome.runtime.getManifest().version}</p>
  </div>`;
}

// ---------------------------------------------------------------------------------------------
// Space editor (popover)

export function SpaceEditor({ space, canDelete, onClose }) {
  const [name, setName] = useState(space.name);
  const update = (patch) => send({ type: 'updateSpace', spaceId: space.id, ...patch });
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  return html`<div class="sheet-backdrop" onMouseDown=${(e) => { if (e.target === e.currentTarget) { update({ name }); onClose(); } }}>
    <div class="sheet" role="dialog" aria-label="Edit space">
      <div class="sheet-title">Edit space</div>
      <input class="sheet-input" value=${name} onInput=${(e) => setName(e.currentTarget.value)} aria-label="Space name"
        onKeyDown=${(e) => { if (e.key === 'Enter') { update({ name }); onClose(); } }} autofocus />
      <div class="sheet-label">Icon</div>
      <div class="emoji-grid">
        ${SPACE_ICONS.map((icon) => html`<button class=${`emoji-btn ${icon === space.icon ? 'selected' : ''}`} onClick=${() => update({ icon })} aria-label=${`Icon ${icon}`}>${icon}</button>`)}
      </div>
      <div class="sheet-label">Color</div>
      <div class="swatches">
        ${Object.entries(SPACE_COLORS).map(([c, hue]) => html`<button class=${`swatch ${c === space.color ? 'selected' : ''}`} title=${c} aria-label=${`Color ${c}`}
          style=${`--h:${hue};--sat:${c === 'graphite' ? '0%' : c === 'slate' ? '18%' : '70%'}`} onClick=${() => update({ color: c })}></button>`)}
      </div>
      <div class="sheet-actions">
        ${canDelete && html`<button class="text-btn danger" onClick=${() => { send({ type: 'deleteSpace', spaceId: space.id }); onClose(); }}>Delete space</button>`}
        <span class="grow"></span>
        <button class="btn primary" onClick=${() => { update({ name }); onClose(); }}>Done</button>
      </div>
    </div>
  </div>`;
}
