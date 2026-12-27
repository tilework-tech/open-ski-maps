export const projectPoint = (m, { lat, lon }) => [
  Math.round((lon - m.longitude) * m.eastScale),
  Math.round((m.latitude - lat) * m.southScale),
];
export const coordinates = (m, x, z) => [
  +(m.latitude - z / m.southScale).toFixed(6),
  +(m.longitude + x / m.eastScale).toFixed(6),
];
