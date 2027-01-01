// All glyphs share the same viewBox and stroke. Only these local paths are used as markup.
const paths = {
  add: 'M12 4v16M4 12h16',
  minus: 'M4 12h16',
  close: 'm6 6 12 12M18 6 6 18',
  check: 'm4 12 5 5L20 6',
  down: 'm6 9 6 6 6-6',
  right: 'm9 6 6 6-6 6',
  back: 'm10 5-7 7 7 7M3 12h18',
  next: 'M14 5l7 7-7 7M3 12h18',
  search: '<circle cx="10.5" cy="10.5" r="7.1"/><path d="m16 16 5 5"/>',
  bookmark: 'M6 5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16l-6-4-6 4Z',
  expand: 'M8 3H4a1 1 0 0 0-1 1v4m13-5h4a1 1 0 0 1 1 1v4M3 16v4a1 1 0 0 0 1 1h4m13-5v4a1 1 0 0 1-1 1h-4',
  collapse: 'M3 8h5V3m8 0v5h5M3 16h5v5m8 0v-5h5',
  menu: 'M3 8h18M3 16h14',
  notes: 'M6.5 5V4a2 2 0 0 1 2-2H19a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-1M5 6h10a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2Zm2 5h6m-6 4h4',
  link: 'm9 15 6-6m-5.5-1L12 5.5a4.6 4.6 0 1 1 6.5 6.5L16 14.5M8 9.5 5.5 12a4.6 4.6 0 1 0 6.5 6.5l2.5-2.5',
  unlink: 'M5 2v3M2 5h3m17 14h-3m0 0v3M8 2v2m8 16v2M4 8H2m20 8h-2M14 10l-4 4m0-7 2-2a5 5 0 1 1 7 7l-2 2m-3 3-2 2a5 5 0 1 1-7-7l2-2',
  graph: '<circle cx="12" cy="4.5" r="2.8"/><circle cx="4.8" cy="18" r="2.8"/><circle cx="19.2" cy="18" r="2.8"/><path d="M6 15.5 10.7 7m2.6 0 4.7 8.5M8 18h8"/>',
  orbit: '<circle cx="12" cy="12" r="3.3"/><ellipse rx="11.8" ry="5.9" cx="12" cy="12" transform="rotate(-37 12 12)"/><circle cx="18.8" cy="4.3" r="2" fill="currentColor"/>',
  view: '<path d="M3 6h3m5 0h10M3 18h3m5 0h10M3 12h10m5 0h3"/><circle cx="8.5" cy="6" r="2.1"/><circle cx="15.5" cy="12" r="2.1"/><circle cx="8.5" cy="18" r="2.1"/>',
  target: '<circle cx="12" cy="12" r="7.7"/><path d="M12 2v4m0 12v4M2 12h4m12 0h4"/><circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none"/>',
  play: '<path fill="currentColor" stroke="none" d="M6.5 4.8a1.2 1.2 0 0 1 1.8-1.1L20 11a1.2 1.2 0 0 1 0 2L8.3 20.3a1.2 1.2 0 0 1-1.8-1.1Z"/>',
  pause: '<path stroke-width="3.7" d="M8 5v14m8-14v14"/>',
  volume: 'M3 9h4l5-5v16l-5-5H3Zm13 0a5 5 0 0 1 0 6m2.5-9a8.8 8.8 0 0 1 0 12',
  keyboard: 'M4 5h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2ZM6 9h.1M10 9h.1M14 9h.1M18 9h.1M6 12h.1M10 12h.1M14 12h.1M18 12h.1M8 15h8',
  guide: '<circle cx="12" cy="12" r="9.5"/><path d="M9 9a3 3 0 1 1 4.6 2.6c-1.1.6-1.6 1.2-1.6 2.4m0 3v.1"/>',
  analytics: 'M3 20h18M6 16V9m6 7V4m6 12v-4',
  delete: 'M3 6h18M9 6V3h6v3M5 6l1.2 13A2 2 0 0 0 8 21h8a2 2 0 0 0 1.8-2L19 6m-9 4v7m4-7v7',
  export: 'M3 15v4a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-4M12 3v12m-5-5 5 5 5-5',
  import: 'M3 15v4a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-4M12 15V3M7 8l5-5 5 5',
  moon: 'M20.8 14A9.2 9.2 0 1 1 10 3.2 8 8 0 0 0 20.8 14Z',
  book: 'M12 6c-3-2-6-2-10-1v14c4-1 7-1 10 1 3-2 6-2 10-1V5c-4-1-7-1-10 1Zm0 0v14',
  pen: 'm15 5 4 4m-2-6-13 13-1 5 5-1L21 7a2.8 2.8 0 0 0-4-4Z',
  spark: 'M10 3Q10 12 2 13q8 1 8 9 1-8 9-9-8-1-9-10Zm9-1v6m-3-3h6',
  audio: 'M3 10v4m4.5-8v12M12 2v20m4.5-14v8m4.5-6v4',
  flask: 'M9 3h6M10 3v7L4 19a1.4 1.4 0 0 0 1.2 2h13.6a1.4 1.4 0 0 0 1.2-2l-6-9V3M7.2 14h9.6',
  compass: '<circle cx="12" cy="12" r="9.5"/><path d="m17 7-3.2 6.8L7 17l3.2-6.8Z"/>',
  layers: 'm12 2 10 5-10 5L2 7 12 2Zm-10 10 10 5 10-5M2 17l10 5 10-5',
  globe: '<circle cx="12" cy="12" r="9.5"/><ellipse cx="12" cy="12" rx="4.5" ry="9.5"/><path d="M2.5 12h19"/>',
  tree: 'M9 3h6v5H9zM2 16h6v5H2zm14 0h6v5h-6zm-4-8v4m-7 4v-4h14v4',
  image: '<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="8.5" r="1.7"/><path d="m3 18 4-4 4 4 6-7 4 4"/>',
  attach: 'M20 11.4 10.7 21a5.4 5.4 0 0 1-7.6-7.6L13.4 3a3.7 3.7 0 0 1 5.2 5.2L8.3 18.5a2 2 0 0 1-2.8-2.8L15 6.2',
  dictate: 'M3 18 8 5h1l5 13M5 14h7m4-10h6m-3 0v16m-3 0h6',
  rewind: 'M4 11a8 8 0 1 0 3-5.3L4 8m0-5v5h5M9 11v5m3-3a1.5 1.5 0 0 1 3 0v1.5a1.5 1.5 0 0 1-3 0z',
  mic: 'M9 5a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0Zm-4 6a7 7 0 0 0 14 0m-7 7v4M8 22h8',
  split: '<rect x="2.5" y="4" width="19" height="16" rx="2"/><path d="M12 4v16"/>',
  code: 'm7 7-5 5 5 5m10-10 5 5-5 5m-3-13-4 16',
  task: 'M20 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h10M8 11l4 4L22 4',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>',
  note: 'M5 3h10l5 5v11a2 2 0 0 1-2 2H5a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Zm9 0v6h6M8 12h8m-8 4h6',
  star: 'm12 2 3 6.4 7 1-5 5 1.2 7L12 18l-6.3 3.4 1.2-7-5-5 7-1Z',
  disk: 'M4 4h16a1 1 0 0 1 1 1v10H3V5a1 1 0 0 1 1-1ZM2 19h20',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 20c1.5-4 5-6 8-6s6.5 2 8 6"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c1.2-3.5 3.9-5.2 6.5-5.2s5.3 1.7 6.5 5.2"/><path d="M16.5 5.2a3 3 0 0 1 0 5.6M18 14.8c2 .7 3.4 2.3 4 5.2"/>',
  cloud: 'M7 18h10a4 4 0 0 0 .8-7.9A5.5 5.5 0 0 0 7.2 8.7 3.7 3.7 0 0 0 7 18Z',
  cloudOff: 'M3 3l18 18M9.5 6.2A5.5 5.5 0 0 1 17.8 10a4 4 0 0 1 2.7 5.8M17 18H7a3.7 3.7 0 0 1-.4-7.4',
  sync: 'M20 11a8 8 0 0 0-14.5-4.5L3 9m1-5v5h5M4 13a8 8 0 0 0 14.5 4.5L21 15m-1 5v-5h-5',
  share: '<circle cx="18" cy="5.5" r="2.7"/><circle cx="6" cy="12" r="2.7"/><circle cx="18" cy="18.5" r="2.7"/><path d="m8.4 10.6 7.2-3.7m-7.2 6.5 7.2 3.7"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  logout: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4m7 14 5-5-5-5m5 5H9',
};

export function icon(name) {
  const content = Object.hasOwn(paths, name) ? paths[name] : paths.note;
  return `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${content[0] === '<' ? content : `<path d="${content}"/>`}</svg>`;
}

export function initIcons(scope = document) {
  for (const el of scope.querySelectorAll('i[data-icon]')) {
    el.outerHTML = icon(el.dataset.icon);
  }
}
