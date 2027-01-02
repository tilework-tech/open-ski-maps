/**
 * The address of a place in Google Maps, which needs no key. A name could lead to
 * another place that is called the same, so this asks for the coordinates.
 */
export const googleMaps = ([lat, lon]) =>
  "https://www.google.com/maps/search/?api=1&query=" +
  encodeURIComponent(lat + "," + lon);
