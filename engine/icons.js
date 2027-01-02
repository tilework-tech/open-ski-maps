// Stroke paths on a 24 unit grid.
export const icons = {
  smallJump: "M2 18h2q8 0 11-5l3 5h4",
  mediumJump: "M2 18h2q8 0 11-9l3 9h4",
  largeJump: "M2 18h2q8 0 11-13l3 13h4",
  box: "M3 11l12-5 6 3v6l-12 5-6-3zM3 11l6 3 12-5M9 14v6",
  rail: "M2 13l20-7M6 12v7m12-12v7",
  tube: "M3 11l13-5a4 4 0 0 1 4 7l-13 5M9 14.5a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0",
  halfpipe: "M2 6v2a10 10 0 0 0 20 0V6M5 6v2a7 7 0 0 0 14 0V6",
  wallride: "M3 4h18v12H3zM5 20l6-9 8 9",

  note: "M5 4h14v11l-5 5H5zM14 20v-5h5M9 9h6",
  exit: "M4 12h15m-6-6 6 6-6 6",
  hazard: "M12 4v10m0 5v.5",

  parking: "M8 21V4h6a5 5 0 0 1 0 10H8",
  transit:
    "M5 17V6q0-3 7-3t7 3v11zM5 11h14M8 17v3m8-3v3M8.5 14h.01M15.5 14h.01",
  ski: "M15.5 5a2 2 0 1 1-4 0 2 2 0 1 1 4 0M12 9l-4 4 5 2-2 4M12 9l5 3M3 17l16 5q2 .4 2.5-1",
  dining: "M6 3v5a2.5 2.5 0 0 0 5 0V3M8.5 3v18M17.5 21V3Q14 6 14 13h3.5",
  essentials: "M9 3h6v6h6v6h-6v6H9v-6H3V9h6z",

  corduroy: "M4 20 8 4M9.3 20l1.4-16M14.7 20 13.3 4M20 20 16 4",
  locate: "M12 2v4m0 12v4M2 12h4m12 0h4 M19 12a7 7 0 1 1-14 0 7 7 0 1 1 14 0",
  drop: "M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0zM12 6v8m-4-4h8",
  find: "M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0 M15 15l6 6",
  camera: "M3 7h4l2-3h6l2 3h4v13H3z M16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0",
  down: "m5 9 7 7 7-7",
  route:
    "M8 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0ZM8 18h9a3 3 0 0 0 0-6H7a3 3 0 0 1 0-6h9M21 6a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0Z",
  layers: "m2 8 10-5 10 5-10 5zM2 12l10 5 10-5M2 16l10 5 10-5",
  download: "M12 3v12m-5-5 5 5 5-5M4 20h16",
  plus: "M12 5v14M5 12h14",
  minus: "M5 12h14",
  home: "M4 9V4h5m6 0h5v5M4 15v5h5m6 0h5v-5M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0",
  info: "M12 16v-4h-1m1-4h.01M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0",
  check: "m4 12 5 5 11-11",
  peak: "m2 20 8-15 5 9 3-5 5 11zM7 11l3 2 3-2",
  angle: "M22 19H2L19 4M13 19q0-5-4-6",
  lodge: "M2 11 12 3l10 8M5 9v12h14V9m-9 12v-7h4v7",
  Clear:
    "M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0M12 1v2m0 18v2M1 12h2m18 0h2M4 4l1.5 1.5m13 13L20 20M4 20l1.5-1.5m13-13L20 4",
  Moon: "M20 14.5A8.5 8.5 0 1 1 9.5 4a6.8 6.8 0 0 0 10.5 10.5Z",
  Overcast: "M6 18a4 4 0 0 1 0-8 6 6 0 0 1 12 1 3.5 3.5 0 0 1 0 7Z",
  Snow: "M12 2v20m-9-5L21 7M3 7l18 10M9 4l3 3 3-3M9 20l3-3 3 3M3 11l4-1-1-4m15 5-4-1 1-4M3 13l4 1-1 4m15-5-4 1 1 4",
  Rain: "M6 14a4 4 0 0 1 0-8 6 6 0 0 1 11 1 3.5 3.5 0 0 1 1 7M8 16l-2 4m7-4-2 5m7-5-2 4",
  Fog: "M5 6h15M2 10h14M7 14h15M3 18h15",
  people:
    "M12 8a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0M2 20v-1a6 6 0 0 1 13 0v1M15.5 4.7a3.5 3.5 0 0 1 0 6.6M18 14.2a6 6 0 0 1 4 5v.8",
  focus:
    "M3 3h5M3 3v5M21 3h-5M21 3v5M3 21h5M3 21v-5M21 21h-5M21 21v-5M12 8v8M8 12h8",
};
export const icon = (name) =>
  '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="' +
  icons[name] +
  '"/></svg>';

/** The icon for a sky, with a moon when it is clear and `style` 3, the night. */
export const skyIcon = (weather, style) =>
  weather === "Partly cloudy"
    ? "Overcast"
    : weather === "Clear" && style === 3
      ? "Moon"
      : weather;
