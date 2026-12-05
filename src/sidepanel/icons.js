// Small line icons drawn for Bend (24x24 grid, stroke = currentColor).
import { html } from '../vendor/preact-htm.js';

const PATHS = {
  plus: 'M12 5v14M5 12h14',
  close: 'M6 6l12 12M18 6L6 18',
  chevron: 'M9 6l6 6-6 6',
  folder: 'M3.5 7.5a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z',
  folderOpen: 'M3.5 17.5V7.5a2 2 0 0 1 2-2h4l2 2h6a2 2 0 0 1 2 2v1M3.5 17.5l2.6-6.2a1.5 1.5 0 0 1 1.4-.9h12.2a1 1 0 0 1 .9 1.4l-2.3 5.4a1.5 1.5 0 0 1-1.4.8H3.5z',
  sparkle: 'M12 3.5l1.6 4.4 4.4 1.6-4.4 1.6L12 15.5l-1.6-4.4L6 9.5l4.4-1.6zM18.5 15l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z',
  sweep: 'M12 4v8M7 20l1.5-8h7L17 20M5 20h14',
  archive: 'M4 5h16v4H4zM5.5 9v9.5a1.5 1.5 0 0 0 1.5 1.5h10a1.5 1.5 0 0 0 1.5-1.5V9M10 13h4',
  settings: 'M12 15.2a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4zM19.4 13.5l1.6 1.2-1.8 3.1-1.9-.6a7.6 7.6 0 0 1-1.6.9l-.4 2h-3.6l-.4-2a7.6 7.6 0 0 1-1.6-.9l-1.9.6-1.8-3.1 1.6-1.2a7.4 7.4 0 0 1 0-1.9L4.2 9.4 6 6.3l1.9.6a7.6 7.6 0 0 1 1.6-.9l.4-2h3.6l.4 2a7.6 7.6 0 0 1 1.6.9l1.9-.6 1.8 3.1-1.6 1.2a7.4 7.4 0 0 1 0 1.9z',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4',
  reset: 'M4 12a8 8 0 1 0 2.4-5.7M4 4v4.5h4.5',
  more: 'M6 12h.01M12 12h.01M18 12h.01',
  back: 'M15 6l-6 6 6 6',
  forward: 'M9 6l6 6-6 6',
  reload: 'M19 12a7 7 0 1 1-2.1-5M19 4.5V9h-4.5',
  star: 'M12 4l2.4 5 5.4.6-4 3.7 1.1 5.4L12 16l-4.9 2.7 1.1-5.4-4-3.7 5.4-.6z',
  pin: 'M9 4h6M10 4v5l-3 4h10l-3-4V4M12 13v7',
  unpin: 'M9 4h6M10 4v5l-3 4h10l-3-4V4M12 13v7M4 4l16 16',
  trash: 'M5 7h14M10 7V5h4v2M7 7l1 12.5h8L17 7M10.5 11v5M13.5 11v5',
  edit: 'M5 19h3.5L19 8.5 15.5 5 5 15.5zM13.5 7l3.5 3.5',
  copy: 'M9 9h10v10H9zM5 15V5h10',
  link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
  sound: 'M5 10v4h3l4 3.5v-11L8 10zM15.5 9.5a3.5 3.5 0 0 1 0 5M18 7a7 7 0 0 1 0 10',
  muted: 'M5 10v4h3l4 3.5v-11L8 10zM16 10l4 4M20 10l-4 4',
  layers: 'M12 4l8 4-8 4-8-4zM4 12l8 4 8-4M4 16l8 4 8-4',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  group: 'M4 6.5h7M4 12h16M4 17.5h11',
  ungroup: 'M4 7h16M4 12h16M4 17h16',
  window: 'M4 5h16v14H4zM4 9h16',
  command: 'M9 6a3 3 0 1 0-3 3h12a3 3 0 1 0-3-3v12a3 3 0 1 0 3-3H6a3 3 0 1 0 3 3z',
  space: 'M4.5 6.5a2 2 0 0 1 2-2h11a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2h-11a2 2 0 0 1-2-2zM9 4.5v15',
  globe: 'M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM4 12h16M12 4c2.2 2.3 3.2 5 3.2 8s-1 5.7-3.2 8c-2.2-2.3-3.2-5-3.2-8s1-5.7 3.2-8z',
  history: 'M12 20a8 8 0 1 0-8-8M4 12V7.5M4 12h4.5M12 8v4l3 2',
  arrowRight: 'M5 12h14M13 6l6 6-6 6',
  download: 'M12 4v11M7 10l5 5 5-5M5 19h14',
  upload: 'M12 15V4M7 9l5-5 5 5M5 19h14',
  keyboard: 'M3.5 7h17v10h-17zM7 10.5h.01M10.5 10.5h.01M14 10.5h.01M17 10.5h.01M8 14h8',
  panelLeft: 'M4 5h16v14H4zM9.5 5v14',
  split: 'M4 5h7v14H4zM13 5h7v14h-7z',
  moon: 'M19 14.5A7.5 7.5 0 0 1 9.5 5a7.5 7.5 0 1 0 9.5 9.5z',
  sun: 'M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4',
};

export function Icon({ name, size = 16, class: cls = '', title }) {
  const d = PATHS[name] || PATHS.globe;
  return html`<svg class=${`icon ${cls}`} width=${size} height=${size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden=${title ? undefined : 'true'} role=${title ? 'img' : undefined}>
    ${title && html`<title>${title}</title>`}
    ${d.split('M').filter(Boolean).map((seg) => html`<path d=${`M${seg}`} />`)}
  </svg>`;
}
