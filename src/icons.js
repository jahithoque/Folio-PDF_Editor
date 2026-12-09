const paths = {
  folio: 'M7 2.5h6l5 5V19a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V4.5a2 2 0 0 1 2-2Z M13 2.5v5h5 M9 12h5m-5 4h4',
  file: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z M14 2v6h6 M8 13h8m-8 4h5',
  files: 'M14 2h3l4 4v11a2 2 0 0 1-2 2h-2 M8 5h4l5 5v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z M12 5v5h5',
  upload: 'M12 16V4m-5 5 5-5 5 5 M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4',
  download: 'M12 4v12m-5-5 5 5 5-5 M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3',
  undo: 'M9 14 4 9l5-5 M4 9h10a6 6 0 0 1 6 6v3',
  redo: 'm15 14 5-5-5-5 M20 9H10a6 6 0 0 0-6 6v3',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  left: 'm15 6-6 6 6 6',
  right: 'm9 6 6 6-6 6',
  up: 'm6 15 6-6 6 6',
  down: 'm6 9 6 6 6-6',
  fit: 'M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5',
  sparkles: 'M10 3c.5 4.5 2.5 6.5 7 7-4.5.5-6.5 2.5-7 7-.5-4.5-2.5-6.5-7-7 4.5-.5 6.5-2.5 7-7Zm8 12v6m-3-3h6m-3-15v4m-2-2h4',
  lock: 'M7 10V7a5 5 0 0 1 10 0v3 M5 10h14v11H5z M12 14v3',
  select: 'm4 3 16 9-8 1-3 7z',
  text: 'M4 7V4h16v3 M12 4v16m-4 0h8',
  highlight: 'm5 15 9-10 5 5-9 10H5z M12 7l5 5 M4 21h9',
  whiteout: 'm3 15 10-10a2 2 0 0 1 3 0l4 4a2 2 0 0 1 0 3l-8 8H8z M8 11l8 8m-5 1h10',
  image: 'M3 4h18v16H3z M3 16l5-5 4 4 3-3 6 6 M16 8h.01',
  pen: 'm12 19 8-8-7-7-8 8-2 9z M13 4l2-2 7 7-2 2 M3 21l6-6',
  rotate: 'M20 7v5h-5 M20 12a8 8 0 1 0-2 5.3',
  trash: 'M4 7h16 M9 7V4h6v3 M6 7l1 13h10l1-13 M10 11v5m4-5v5',
  sliders: 'M4 6h5m4 0h7M4 12h10m4 0h2M4 18h2m4 0h10 M9 4v4m5 2v4M6 16v4',
};

export function icon(name) {
  return `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[name]}"/></svg>`;
}
