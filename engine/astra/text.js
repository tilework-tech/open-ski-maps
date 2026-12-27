import { ShapeGeometry } from "three";
import { FontLoader } from "three/addons/loaders/FontLoader.js";
import face from "three/examples/fonts/helvetiker_bold.typeface.json" with { type: "json" };

const font = new FontLoader().parse(face);

/**
 * Flat centered lettering, or null when nothing can be drawn. The font has no
 * accents, so they are dropped, and glyphs it lacks are skipped.
 */
export function letters(text, height) {
  const known = [...text.normalize("NFD")]
    .filter((c) => c in font.data.glyphs)
    .join("")
    .trim();
  if (!known) return null;
  const geometry = new ShapeGeometry(font.generateShapes(known, height), 3);
  geometry.computeBoundingBox();
  const { min, max } = geometry.boundingBox;
  geometry.userData.width = max.x - min.x;
  return geometry.center();
}
