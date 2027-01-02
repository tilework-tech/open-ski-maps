const paths = {
  map: 'M3 5l6-2 6 2 6-2v16l-6 2-6-2-6 2zM9 3v16m6-14v16',
  table: 'M3 4h18v16H3zM3 9h18M3 14h18M9 4v16',
  arrow: 'M4 12h16m-7-7 7 7-7 7',
  external: 'M5 19 19 5M6 5h13v13',
  mountain: 'M2 19 10 5l5 9 3-5 5 10zM7 11l3 1 2-2',
  cube: 'M12 2 3 7v10l9 5 9-5V7L12 2zM3 7l9 5 9-5m-9 5v10M8 5l9 5',
  locate: 'M21 3 3 10l8 3 3 8z',
  pin: 'M19 10c0 5-7 12-7 12S5 15 5 10a7 7 0 1 1 14 0m-5 0a2 2 0 1 0-4 0 2 2 0 0 0 4 0',
  download: 'M12 3v12m-5-5 5 5 5-5M4 20h16',
  plus: 'M5 12h14M12 5v14',
  minus: 'M5 12h14',
  fit: 'M3 9V3h6m6 0h6v6m0 6v6h-6M9 21H3v-6',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6',
  feed: 'M4 5h16v11H9l-5 4zM8 9h8M8 12h5',
  person: 'M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21v-1a8 8 0 0 1 16 0v1',
  github:
    'M9 21v-3c-4 1-4-2-6-2m12 5v-3.5c0-1-.2-1.5-.7-2 3.8-.5 6.2-2.2 6.2-6.1 0-1.4-.5-2.6-1.6-3.6.3-1 .4-2-.2-3.5-1.4 0-2.7.7-3.8 1.5a12 12 0 0 0-5.9 0C7.8 3 6.6 2.3 5.2 2.3c-.6 1.5-.5 2.5-.2 3.5a4.9 4.9 0 0 0-1.6 3.6c0 3.9 2.5 5.6 6.3 6.1-.5.5-.7 1-.7 2V21',
}
export const icon = (name: keyof typeof paths) =>
  `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[name]}"/></svg>`
