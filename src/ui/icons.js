// Small line-icon set for the toolbar (24×24, drawn with the current text colour).
const svg = (body, extra = '') => `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"${extra}>${body}</svg>`;

export const ICONS = {
  new: svg('<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><path d="M12 11v6M9 14h6"/>'),
  open: svg('<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v1"/><path d="M3 7v10a2 2 0 0 0 2 2h12.5a2 2 0 0 0 1.9-1.4L21.8 12a1 1 0 0 0-1-1.3H8.2a2 2 0 0 0-1.9 1.4L4 19"/>'),
  save: svg('<path d="M5 3h11l5 5v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"/><path d="M7 3v5h8V3"/><path d="M7 21v-7h10v7"/>'),
  undo: svg('<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>'),
  redo: svg('<path d="m15 14 5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/>'),
  select: svg('<path d="M5 3l14 7.5-6.2 1.6L10 18z"/><path d="m13 12 5 6"/>'),
  point: svg('<circle cx="12" cy="12" r="3.2" fill="currentColor"/><path d="M4 20h16" opacity=".35"/>'),
  line: svg('<path d="M4 19 20 5"/><circle cx="4" cy="19" r="1.6" fill="currentColor"/><circle cx="20" cy="5" r="1.6" fill="currentColor"/>'),
  angle: svg('<path d="M20 19H4l11-13"/><path d="M10.2 19a6 6 0 0 0-1.6-4.3"/>'),
  text: svg('<path d="M5 6V4h14v2"/><path d="M12 4v16"/><path d="M9 20h6"/>'),
  grid: svg('<rect x="3.5" y="3.5" width="17" height="17" rx="1.5"/><path d="M9.2 3.5v17M14.8 3.5v17M3.5 9.2h17M3.5 14.8h17"/>'),
  axis: svg('<path d="M3 17h17"/><path d="m17 14 3 3-3 3"/><path d="M6 15.5v3M10 15.5v3M14 15.5v3"/><path d="M5 5v8" opacity=".35"/>'),
  front: svg('<rect x="8" y="8" width="12" height="12" rx="1.5" fill="currentColor" fill-opacity=".25"/><path d="M4 16V5a1 1 0 0 1 1-1h11"/>'),
  forward: svg('<path d="M12 19V5"/><path d="m6 11 6-6 6 6"/>'),
  backward: svg('<path d="M12 5v14"/><path d="m6 13 6 6 6-6"/>'),
  back: svg('<rect x="4" y="4" width="12" height="12" rx="1.5"/><path d="M20 8v11a1 1 0 0 1-1 1H8" /><rect x="8" y="8" width="12" height="12" rx="1.5" fill="currentColor" fill-opacity=".25" stroke="none"/>'),
  duplicate: svg('<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>'),
  delete: svg('<path d="M4 7h16"/><path d="M10 11v6M14 11v6"/><path d="M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12"/><path d="M9 7V4h6v3"/>'),
  layers: svg('<path d="m12 3 9 5-9 5-9-5z"/><path d="m3 13 9 5 9-5"/>'),
  keyboard: svg('<rect x="2.5" y="6" width="19" height="12" rx="2"/><path d="M6 10h.01M9.5 10h.01M13 10h.01M16.5 10h.01M7.5 14h9"/>'),
  options: svg('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>'),
  zoomIn: svg('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5M11 8v6M8 11h6"/>'),
  zoomOut: svg('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5M8 11h6"/>'),
  fit: svg('<path d="M4 9V5a1 1 0 0 1 1-1h4M15 4h4a1 1 0 0 1 1 1v4M20 15v4a1 1 0 0 1-1 1h-4M9 20H5a1 1 0 0 1-1-1v-4"/>'),
  image: svg('<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="1.8"/><path d="m21 16-5-5-9 9"/>'),
  tex: svg('<path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M5 21h14"/>'),
  rotCcw: svg('<path d="M4 4v5h5"/><path d="M4.6 9A8 8 0 1 1 6 16.5"/>'),
  rotCw: svg('<path d="M20 4v5h-5"/><path d="M19.4 9A8 8 0 1 0 18 16.5"/>'),
  flipH: svg('<path d="M12 3v18" stroke-dasharray="2 2.5"/><path d="M9 7 3 17h6z"/><path d="M15 7l6 10h-6z" fill="currentColor" fill-opacity=".25"/>'),
  flipV: svg('<path d="M3 12h18" stroke-dasharray="2 2.5"/><path d="M7 9 17 3v6z"/><path d="M7 15l10 6v-6z" fill="currentColor" fill-opacity=".25"/>'),
  axes: svg('<path d="M12 21V4"/><path d="m9.5 6.5 2.5-2.5 2.5 2.5"/><path d="M3 13h17"/><path d="m17.5 10.5 2.5 2.5-2.5 2.5"/><path d="M7 11.5v3M16 11.5v3M10.5 8h3M10.5 18h3" opacity=".5"/>'),
  fn: svg('<path d="M3 18c3 0 4-12 9-12s5 8 9 8" /><path d="M3 21h18" opacity=".35"/>'),
};

/** Simple monochrome icons for the module tabs on the left. */
export const MODULE_ICONS = {
  basic: svg('<circle cx="5" cy="18" r="1.8" fill="currentColor"/><circle cx="19" cy="6" r="1.8" fill="currentColor"/><path d="M5 18 19 6"/><path d="M11 20h9"/>'),
  shapes: svg('<path d="M12 4 21 19H3z"/>'),
  graphing: svg('<path d="M4 3v18h17"/><path d="M6 18c3-1 4-11 7-11s4 6 7 7"/>'),
  charts: svg('<path d="M4 21h17"/><rect x="5" y="12" width="3.5" height="8"/><rect x="10.5" y="6" width="3.5" height="14"/><rect x="16" y="9" width="3.5" height="11"/>'),
  number: svg('<path d="M2.5 15h19"/><path d="m19 12.5 2.5 2.5-2.5 2.5M5 12.5 2.5 15 5 17.5"/><path d="M8 13v4M12 13v4M16 13v4"/><circle cx="8" cy="7.5" r="2"/><path d="M10 7.5h6"/>'),
  solids: svg('<path d="M12 3 20 7.5v9L12 21l-8-4.5v-9z"/><path d="M4 7.5 12 12l8-4.5M12 12v9"/>'),
};
