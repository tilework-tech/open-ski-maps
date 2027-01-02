"""Model the two sets of lodges in Blender. Coordinates are local metres, +z south."""
import json
import math
import struct
import sys
from pathlib import Path

import bpy
from mathutils import Vector
from mathutils.geometry import tessellate_polygon

# Opaque sRGB swatches. The fourth color byte carries the finish.
STONE, SNOW, GLASS = "796e65", "e4eff9", "507b94"
WOOD, BEAM, RAIL, CEDAR = "87523e", "472f2e", "b58157", "ad6941"
STEEL, ZINC, SLATE, RED = "263340", "526472", "344956", "ac4133"
CAST, EDGE, SHADE, IVORY = "988980", "bcad9a", "635b59", "d2c6ac"
BOTTOM = -24
SCALE = 128


def linear(hexcode):
    return tuple(((c / 255 + 0.055) / 1.055) ** 2.4 for c in bytes.fromhex(hexcode)) + (
        1.0,
    )


def pairs(points):
    return zip(points, points[1:] + points[:1])


def clockwise(points):
    return sum(a.x * b.y - b.x * a.y for a, b in pairs(points)) < 0


def rectangle(x, z, width, depth):
    return [
        Vector((x + i * width / 2, z + j * depth / 2))
        for i, j in [(-1, -1), (-1, 1), (1, 1), (1, -1)]
    ]


class Building:
    def __init__(self, path, origin, angle):
        self.origin = origin
        self.c, self.s = math.cos(math.radians(angle)), math.sin(math.radians(angle))
        self.outline = []
        self.faces = []
        for x, z in path[:-1]:
            u, v = x - origin[0], z - origin[1]
            self.outline.append(
                Vector((u * self.c + v * self.s, -u * self.s + v * self.c))
            )

    def face(self, color, *vertices):
        self.faces.append((color, vertices))

    def slab(self, ring, lo, hi, color, lid=None, bottom=True):
        ring = ring if clockwise(ring) else ring[::-1]
        for a, b in pairs(ring):
            self.face(color, (*a, lo), (*b, lo), (*b, hi), (*a, hi))
        for tri in tessellate_polygon([ring]):
            self.face(lid or color, *((*ring[i], hi) for i in tri))
            if bottom:
                self.face(color, *((*ring[i], lo) for i in reversed(tri)))

    def box(self, x, z, w, d, lo, hi, color, lid=None):
        self.slab(rectangle(x, z, w, d), lo, hi, color, lid)

    def side(self, i):
        a, b = self.outline[i], self.outline[(i + 1) % len(self.outline)]
        return Wall(self, a, b) if clockwise(self.outline) else Wall(self, b, a)

    def shell(self, height, skin, base=STONE, plinth=2, roof=SNOW):
        self.slab(self.outline, BOTTOM, plinth, base, bottom=False)
        self.slab(self.outline, plinth, height, skin, roof, bottom=False)
        for i in range(len(self.outline)):
            wall = self.side(i)
            if wall.width > 2:
                wall.band(height - 0.47, height + 0.03, 0.22, STEEL)

    def gable(self, x, z, w, d, eave, rise, color=WOOD, ridge=0.5):
        # Pitched wing with a deep boxed fascia, snow return and ridge flashing.
        a, b, t = x - w / 2, x + w / 2, x + (ridge - 0.5) * w
        front, back = z + d / 2, z - d / 2
        peak = eave + rise
        for end, sign in [(front, 1), (back, -1)]:
            points = [(a, end, eave - 0.25), (b, end, eave - 0.25), (t, end, peak)]
            self.face(color, *points[::sign])
        for left, right, low, high in [(a, t, eave, peak), (t, b, peak, eave)]:

            def plane(y):
                return [
                    (left, back - 0.7, low + y),
                    (left, front + 0.7, low + y),
                    (right, front + 0.7, high + y),
                    (right, back - 0.7, high + y),
                ]

            self.face(BEAM, *plane(0)[::-1])
            for lo, hi, paint in [(0, 0.48, STEEL), (0.48, 0.84, SNOW)]:
                p, q = plane(lo), plane(hi)
                for i in range(4):
                    j = (i + 1) % 4
                    if p[i][0] == p[j][0] == t:
                        continue
                    self.face(paint, p[i], p[j], q[j], q[i])
            self.face(SNOW, *plane(0.84))
        self.box(t, z, 0.5, d + 1.6, peak + 0.54, peak + 1, SLATE, SNOW)

    def tower(self, x, z, w, d, base, top, color):
        self.box(x, z, w, d, base, top, color)
        for sign in [-1, 1]:
            for i in range(1, int(w)):
                self.box(
                    x - w / 2 + i,
                    z + d / 2 * sign,
                    0.12,
                    0.22,
                    base,
                    top,
                    BEAM if color == WOOD else SHADE,
                )
        self.box(x, z, w + 0.68, d + 0.68, top, top + 0.52, STEEL, SNOW)

    def mesh(self, name):
        verts, faces, materials = [], [], {}
        # The last faces are the pane openings. Their winding defines the frame basis.
        for color, points in sorted(self.faces, key=lambda f: f[0] == GLASS):
            materials.setdefault(color, len(materials))
            faces.append(tuple(range(len(verts), len(verts) + len(points))))
            for x, z, h in points:
                verts.append((x * self.c - z * self.s, -x * self.s - z * self.c, h))
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(verts, [], faces)
        if mesh.validate():
            raise ValueError("Invalid mesh " + name)
        for color in materials:
            mat = bpy.data.materials.get(color) or bpy.data.materials.new(color)
            mat.diffuse_color = linear(color)
            mesh.materials.append(mat)
        for poly, (color, _) in zip(
            mesh.polygons, sorted(self.faces, key=lambda f: f[0] == GLASS)
        ):
            poly.material_index = materials[color]
        obj = bpy.data.objects.new(name, mesh)
        obj.location = self.origin[0], -self.origin[1], 0
        bpy.context.collection.objects.link(obj)
        return obj


class Wall:
    def __init__(self, building, a, b):
        self.m, self.a = building, a
        self.width = (b - a).length
        self.dx = (b - a).normalized()
        self.out = Vector((-self.dx.y, self.dx.x))

    def at(self, u, d):
        return self.a + u * self.dx + d * self.out

    def panel(self, u, v, near, far, y, top, color, lid=None):
        self.m.slab(
            [self.at(i, j) for i, j in [(u, near), (u, far), (v, far), (v, near)]],
            y,
            top,
            color,
            lid,
        )

    def band(self, y, top, depth, color, lid=None):
        self.panel(0, self.width, -0.12, depth, y, top, color, lid)

    def beam(self, u, y, v, h, d, w, color):
        tangent = Vector((v - u, h - y)).normalized()
        du, dy = -tangent.y * w / 2, tangent.x * w / 2
        points = [
            (u - du, y - dy),
            (v - du, h - dy),
            (v + du, h + dy),
            (u + du, y + dy),
        ]
        front = [(*self.at(i, d), j) for i, j in points]
        back = [(*self.at(i, d - 0.23), j) for i, j in points]
        self.m.face(color, *front)
        self.m.face(color, *back[::-1])
        for i in range(4):
            j = (i + 1) % 4
            self.m.face(color, back[i], back[j], front[j], front[i])

    def windows(self, lo, hi, bay=4.2, margin=0.45, depth=0.12, frame=None):
        count = max(1, round((self.width - 2 * margin) / bay))
        step = (self.width - 2 * margin) / count
        for i in range(count):
            a, b = [self.at(margin + step * j, depth) for j in [i, i + 1]]
            self.m.face(GLASS, (*a, lo), (*b, lo), (*b, hi), (*a, hi))
        if frame:
            self.band(lo - 0.28, lo, depth + 0.34, frame)
            for i in range(count + 1):
                x = margin + step * i
                self.panel(x - 0.14, x + 0.14, depth - 0.1, depth + 0.29, lo, hi, frame)

    def deck(self, h, d, paint=WOOD, posts=BEAM):
        w = self.width
        self.band(h - 0.58, h, d, paint)
        self.panel(0, w, d - 0.32, d, h + 0.54, h + 0.72, STEEL)
        self.panel(-0.08, w + 0.08, d - 0.44, d + 0.1, h + 1.22, h + 1.43, paint, SNOW)
        bays = math.ceil(w / 2)
        for i in range(bays + 1):
            x = 0.13 + (w - 0.26) * i / bays
            self.panel(x - 0.1, x + 0.1, d - 0.28, d, h, h + 1.22, posts)
        n = math.ceil(w / 5)
        for i in range(n + 1):
            x = 0.5 + (w - 1) * i / n
            self.panel(x - 0.3, x + 0.3, d - 1.1, d - 0.46, BOTTOM, h - 0.58, posts)
        for x in [0, w - 0.25]:
            self.panel(x, x + 0.25, 0, d - 0.32, h, h + 1.22, STEEL)

    def lower(self, level, paint=CAST):
        # Recessed ground-level bays and projecting floor slabs on the downhill side.
        self.windows(level + 0.47, level + 3.34, 5.5, 0.65, 0.15, paint)
        self.band(level + 3.35, level + 3.87, 0.83, paint, SNOW)

    def entry(self, level, out=0):
        x = self.width / 2
        self.panel(
            x - 2.38, x + 2.38, out - 0.15, out + 0.53, level, level + 3.41, STEEL
        )
        for i in [-1, 0]:
            a, b = self.at(x + 1.89 * i, out + 0.55), self.at(
                x + 1.89 * (i + 1), out + 0.55
            )
            self.m.face(
                GLASS, (*a, level), (*b, level), (*b, level + 3.1), (*a, level + 3.1)
            )
        self.panel(
            x - 3, x + 3, out - 0.15, out + 2.18, level + 3.4, level + 3.88, BEAM, SNOW
        )
        for sign in [-1, 1]:
            u = x + sign * 2.42
            self.panel(
                u - 0.15, u + 0.15, out + 1.44, out + 1.76, level, level + 3.4, CEDAR
            )

    def truss(self, count, y, top, d, color):
        for i in range(count):
            a, b = i * self.width / count, (i + 1) * self.width / count
            self.beam(a, y, b, top, d, 0.31, color)
            self.beam(a, top, b, y, d + 0.03, 0.31, color)


def k1(m):
    m.shell(13.1, WOOD, plinth=2.9)
    for i in (0, 1, 3, 4, 6, 7):
        w = m.side(i)
        w.windows(3.4, 7.35, 4.6, frame=CEDAR)
        w.windows(7.65, 12.6, 4.6, frame=CEDAR)
        w.band(12.55, 13.36, 1.35, SLATE, SNOW)
        if i in (1, 3):
            w.deck(3.05, 5.6)
            w.band(7.32, 7.69, 1.1, STEEL)
    # Superstar side: projecting, offset roof planes and timber stair lantern.
    m.side(1).entry(3.05)
    m.side(7).lower(-3.2, WOOD)
    m.gable(-14, -5, 37, 29, 13.15, 5.8, SLATE, 0.75)
    m.gable(10.7, 5.9, 25, 21, 13.22, 4.4, STEEL, 0.26)
    m.tower(-5, 6, 8, 8, 3, 20, WOOD)
    Wall(m, Vector((-9, 10)), Vector((-1, 10))).windows(5, 18.5, 3, 2.7)
    m.tower(-9, -6, 3.2, 4, 15, 21.5, SHADE)


def snowshed(m):
    m.shell(9.3, IVORY, plinth=2.6)
    for i in (0, 1, 2, 5, 6, 9, 10, 11, 13, 14, 17, 19, 21):
        w = m.side(i)
        w.windows(5.45, 8.65, 5)
        if w.width > 15:
            w.windows(2.35, 4.78, 5)
            w.band(4.84, 5.39, 0.62, WOOD)
    m.side(5).deck(2.1, 5.3)
    m.side(5).entry(2.1)
    for i in (10, 11, 13, 14):
        m.side(i).lower(-4, WOOD)
    m.gable(26, -20, 19, 25, 9.32, 4.8)
    m.gable(-0.1, -28, 40, 21, 9.37, 4.9, IVORY)
    m.gable(7, 13.8, 30, 27, 9.36, 5.6)
    m.gable(-17, 16, 19, 18, 9.38, 4.3)
    m.tower(10, -6, 9, 11, 4.9, 15, WOOD)
    for x in [-5, 4, 13]:
        m.box(x, 24, 5, 5, 10, 13, BEAM)
        m.gable(x, 24, 5.2, 5, 13, 1.55, IVORY)
        Wall(m, Vector((x - 2.5, 26.5)), Vector((x + 2.5, 26.5))).windows(10.3, 12.9)


def ramshead(m):
    m.shell(8.9, IVORY, plinth=2.2)
    for i in (0, 4, 5, 7, 9, 15, 18, 19):
        w = m.side(i)
        w.windows(2.4, 5.3, 4.8)
        w.windows(5.65, 8.45, 4.8, frame=WOOD)
    m.side(7).deck(2.15, 5.7)
    m.side(7).entry(2.15)
    m.side(9).deck(2.15, 5.3)
    m.gable(-10, -16, 38, 25, 8.99, 5.1, WOOD)
    for x, z, w, d, rise in [
        (-14.8, 4, 10, 18, 4.6),
        (-2.75, 7, 14.5, 30, 7.7),
        (11.6, 4.3, 14, 17.6, 5.7),
    ]:
        m.gable(x, z, w, d, 8.95, rise, SLATE)
        end = z + d / 2
        front = Wall(m, Vector((x - w / 2, end)), Vector((x + w / 2, end)))
        for j in range(5):
            u = w * (0.1 + 0.16 * j)
            h = rise * (1 - abs(u / w - 0.42) * 2) - 1
            if h > 0.6:
                a, b = front.at(u, 0.12), front.at(u + w * 0.15, 0.12)
                m.face(GLASS, (*a, 9.1), (*b, 9.1), (*b, 9.1 + h), (*a, 9.1 + h))
        front.beam(0, 8.96, w / 2, 8.96 + rise, 0.38, 0.43, BEAM)
        front.beam(w / 2, 8.96 + rise, w, 8.96, 0.38, 0.43, BEAM)


def skyeship(m):
    # The north concourse is an open canopy around the existing gondola.
    m.slab(m.outline, BOTTOM, 0.55, STONE, CAST, False)
    main = rectangle(-0.5, 8, 37, 26)
    m.slab(main, 0.55, 10.6, IVORY)
    for a, b in pairs(main):
        w = Wall(m, a, b)
        w.windows(5.6, 9.9, 4.4, frame=STEEL)
        w.windows(1.2, 4.45, 5.8, 1.6)
        w.band(5, 5.47, 0.64, SLATE)
    m.box(-0.5, 8, 39.5, 28, 10.6, 11.3, STEEL, SNOW)
    m.box(3.4, 25, 13.5, 10, 0.5, 6.6, ZINC, SNOW)
    m.gable(3.4, 25, 14, 11, 6.65, 4, SLATE)
    for x in (-17, 1, 20):
        for z in [-15, -6]:
            m.box(x, z, 0.74, 0.74, BOTTOM, 13, STEEL)
    m.side(6).lower(-3.6)
    m.box(4, -12.8, 44, 17, 12.85, 13.6, STEEL, SNOW)
    m.box(7, -22, 26, 6, 12.84, 13.61, SLATE, SNOW)
    for x in (-5, 18):
        m.box(x, -23.5, 0.74, 0.74, BOTTOM, 13, STEEL)
    for z in [-15, -6]:
        w = Wall(m, Vector((-17, z)), Vector((20, z)))
        w.band(9.85, 10.16, 0.3, STEEL)
        w.truss(6, 10.12, 12.9, 0.16, ZINC)
    for x in (-17, 20):
        Wall(m, Vector((x, -16)), Vector((x, -5))).truss(2, 9.6, 12.9, 0.35, STEEL)
    for a, b in pairs(rectangle(5, -13, 11, 11)):
        m.face(STEEL, (*a, 13.7), (*(a + (b - a) * 0.06), 13.7), (5, -13, 19.26))
    for a, b in pairs(rectangle(5, -13, 11, 11)):
        m.face(ZINC, (*a, 13.6), (*b, 13.6), (5, -13, 19.1))
        m.box(a.x, a.y, 0.42, 0.42, 11, 13.7, STEEL)
    m.box(5, -13, 0.4, 0.4, 18.6, 21.3, STEEL)


def bear(m):
    m.shell(9.4, WOOD, plinth=2.6)
    for i in range(4):
        w = m.side(i)
        w.windows(2.9, 5.4, 4.9)
        w.windows(5.95, 9.1, 4.9, frame=RAIL)
        w.band(5.4, 5.94, 0.7, BEAM)
    m.side(1).deck(2.72, 7.8)
    m.side(1).entry(2.72)
    m.side(2).lower(-3.5, BEAM)
    m.gable(-0.5, 0, 38, 50, 9.5, 11, BEAM)
    for x in [-14, 13]:
        m.gable(x, 14, 10, 23, 9.6, 5.1, WOOD)
    front = Wall(m, Vector((-10, 25)), Vector((9, 25)))
    front.windows(10, 14.35, 4.5, frame=RAIL)
    front.truss(3, 14.45, 16.35, 0.35, RAIL)
    m.box(-0.5, 0, 3.3, 43, 19.3, 20.8, SLATE, SNOW)
    m.tower(-10, -10, 3, 3, 13, 18.6, SHADE)


def peak(m):
    m.shell(10.4, SLATE, plinth=2.3)
    for i in (0, 1, 2, 3, 6, 7):
        w = m.side(i)
        w.windows(2.65, 9.85, 3.8, frame=STEEL)
        w.band(9.85, 10.78, 1.42, ZINC, SNOW)
    m.side(2).deck(2.38, 3.3, SLATE)
    for i in (2, 3, 6):
        m.side(i).lower(-3.35, SLATE)
    m.gable(-1, -1, 28, 29, 10.52, 4.35, ZINC, 0.72)
    m.tower(-13, -7, 8, 12, 1, 15.2, RED)
    m.box(3, -5, 5, 8, 13, 15.3, ZINC, SNOW)


def center(m):
    m.shell(8.65, CAST, base=SHADE)
    for i in (0, 4, 5, 6, 8, 9, 12, 17, 18, 19, 23):
        w = m.side(i)
        w.windows(1.25, 4.2, 5.1)
        w.windows(4.9, 8.2, 5.1, frame=EDGE)
        w.band(8.15, 8.92, 1.05, EDGE, SNOW)
    for i in (5, 6, 9, 12, 17, 18, 19, 23):
        m.side(i).lower(-4.1, CAST)
    for i in (5, 6, 18):
        m.side(i).deck(4.55, 4.8, CAST, EDGE)
    # Split levels of the center open toward the tram plaza.
    for x, z, w, d, h in [
        (-10, -21, 24, 42, 14.3),
        (18, 1, 33, 13, 12.35),
        (-33, 13, 18, 18, 11.86),
    ]:
        ring = rectangle(x, z, w, d)
        m.slab(ring, 8.64, h, WOOD)
        for a, b in pairs(ring):
            wall = Wall(m, a, b)
            wall.windows(9.2, h - 0.45, 5.2, frame=CAST)
            wall.band(h - 0.48, h + 0.13, 0.7, EDGE, SNOW)
        m.box(x, z, w + 0.25, d + 0.25, h, h + 0.14, CAST, SNOW)
    m.tower(-15, -27, 10, 9, 14.3, 17.9, CAST)
    for x in [-19, -11, -3]:
        m.box(x, -3, 1.05, 6, 8.6, 15.2, EDGE, SNOW)


def nest(m):
    m.slab(m.outline, BOTTOM, 1.3, CAST, EDGE, False)
    m.box(1, -0.5, 18, 21, 1.3, 5.8, SHADE)
    for i in (0, 3):
        m.side(i).lower(-3.8, STEEL)
    m.side(1).deck(1.43, 4, CAST, STEEL)
    for x in (-9, 11):
        for z in (-14, -6, 2, 9):
            m.box(x, z, 0.53, 0.53, 1.3, 6, STEEL)
    for i in (0, 2, 3):
        w = m.side(i)
        w.band(5.45, 6.13, 1.35, STEEL)
        w.windows(6.09, 12.6, 3.1, 0.04, 0.81)
        w.truss(4, 6, 12.8, 1.27, STEEL)
        w.band(12.54, 13.18, 1.44, STEEL, SNOW)
    m.slab(m.outline, 5.8, 13.12, SLATE, SNOW)
    m.box(1, 7, 24, 7, 4, 14.25, CAST, SNOW)
    Wall(m, Vector((-11, 10.5)), Vector((13, 10.5))).windows(9, 10.25, 6, 2, 1.1)
    m.box(5, 6, 7, 4, 14.2, 15.38, ZINC, SNOW)


def cliff(m):
    m.slab(m.outline, BOTTOM, 4, CAST, EDGE, False)
    for i in (0, 3, 4, 5):
        m.side(i).lower(-0.32, EDGE)
        m.side(i).lower(-4.55, CAST)
    for i in (4, 5):
        m.side(i).lower(-8.78, SHADE)
    # Set each slab back toward the atrium. Keep the valley-facing elevation banded.
    for level in range(10):
        y = 4 + level * 3.24
        scale = 1 - 0.022 * level
        ring = [v * scale for v in m.outline]
        m.slab(ring, y, y + 3.24, SHADE, EDGE, False)
        for i, (a, b) in enumerate(pairs(ring)):
            w = Wall(m, a, b) if clockwise(ring) else Wall(m, b, a)
            w.windows(y + 0.6, y + 3.13, 4.15, 0.25)
            w.band(y, y + 0.58, 1.27, EDGE, SNOW)
            if i == 5:
                for j in range(1, 10):
                    x = j * w.width / 10
                    w.panel(x - 0.105, x + 0.105, 0.22, 1.13, y + 0.58, y + 3.24, WOOD)
    m.box(-2, 18, 9, 10, 3, 37.2, STEEL, SNOW)
    wall = Wall(m, Vector((-6.5, 23)), Vector((2.5, 23)))
    for i in range(5):
        wall.windows(4 + i * 6.48, 10.2 + i * 6.48, 3)
    m.box(5, 0, 41, 20, 36.37, 40.46, CAST)
    m.box(5, 0, 45, 23, 40.46, 41.3, EDGE, SNOW)
    for a, b in pairs(rectangle(5, 0, 41, 20)):
        Wall(m, a, b).windows(36.94, 40.2, 4.3)
    m.box(-18, -1, 11, 10, 36.4, 37.2, EDGE)
    m.box(-18, -1, 10, 9, 37.2, 37.3, "4896ad")


def creekside(m):
    m.shell(10.1, CAST)
    for i in (0, 2, 6, 7, 8):
        w = m.side(i)
        w.windows(1.5, 4.9, 4.3, frame=EDGE)
        w.windows(5.52, 9.62, 4.3, frame=CEDAR)
        w.band(9.6, 10.5, 0.98, EDGE, SNOW)
    for i in (2, 6, 7, 8):
        m.side(i).lower(-3.8, WOOD)
    m.side(2).deck(5.31, 4.4, WOOD, STONE)
    m.side(6).deck(5.31, 3.9, CAST, STONE)
    m.box(-5, -5, 21, 18, 10.1, 11.45, ZINC, SNOW)
    m.box(-9, -5, 5.2, 9, 11.4, 12.91, CAST, SNOW)
    m.tower(-15, -10, 6, 9, 2, 13.35, WOOD)


def summit(m):
    m.slab(m.outline, BOTTOM, 3, CAST, EDGE, False)
    ring = [
        Vector(p)
        for p in [
            (-10, 18),
            (4, 18),
            (6, 4),
            (11, 4),
            (11, -14),
            (9, -18),
            (5, -21),
            (0, -22),
            (-8, -21),
            (-12, -18),
            (-12, -9),
            (-10, -8),
        ]
    ]
    m.slab(ring, 3, 13, STEEL, SNOW)
    for a, b in pairs(ring):
        w = Wall(m, a, b)
        for lo in [3.6, 8.32]:
            w.windows(lo, lo + 4.2, 3.1, 0.11, 0.34)
        w.band(7.78, 8.33, 0.86, ZINC)
        w.band(12.45, 13.39, 1.42, EDGE, SNOW)
    for i in (3, 5, 6):
        m.side(i).lower(-2.95, SLATE)
    m.side(6).deck(3.27, 4.4, CAST, STEEL)
    m.box(-2, 8, 12, 12, 13, 15.3, ZINC, SNOW)
    # Freestanding concrete portal and switchback stair on the terrace.
    m.box(7, 11.5, 7.4, 13, BOTTOM, 2.96, CAST, EDGE)
    for z in [6, 17]:
        m.box(8, z, 4, 0.64, 2.8, 15.5, EDGE)
    m.box(8, 11.5, 4.4, 12, 15.5, 16.2, EDGE, SNOW)
    for j in range(20):
        z = 7 + min(j, 19 - j) * 1.02
        m.box(
            7.2 if j < 10 else 9,
            z,
            1.8,
            1.04,
            2.9 + j * 0.26,
            3.38 + j * 0.26,
            CAST,
            SNOW,
        )
    m.box(8, 16.55, 3.65, 1.34, 5.12, 5.75, EDGE, SNOW)


DESIGNS = {
    "K-1 Lodge": (46, k1),
    "Snowshed Lodge": (46, snowshed),
    "Ramshead Lodge": (50, ramshead),
    "Skyeship Lodge": (2, skyeship),
    "Bear Mountain Lodge": (-3, bear),
    "Peak Lodge": (-59, peak),
    "Snowbird Center": (23, center),
    "The Nest": (-2, nest),
    "The Cliff Lodge": (-20, cliff),
    "Creekside Lodge": (-14, creekside),
    "The Summit": (20, summit),
}


def export(objects, output):
    # Fixed, self-contained glTF profile. No textures or external buffer URIs.
    blob = bytearray()
    nodes, meshes, views, accessors = [], [], [], []

    def view(data, **options):
        views.append(
            dict(buffer=0, byteOffset=len(blob), byteLength=len(data), **options)
        )
        blob.extend(data)
        blob.extend(bytes(-len(blob) % 4))
        return len(views) - 1

    def accessor(index, kind, component, count, **options):
        accessors.append(
            dict(
                bufferView=index,
                type=kind,
                componentType=component,
                count=count,
                **options
            )
        )
        return len(accessors) - 1

    for obj, feature in objects:
        mesh = obj.data
        vertices, polygons, lookup = [], [], {}
        panes = 0
        for f in mesh.polygons:
            mat = mesh.materials[f.material_index]
            glass = mat.name == GLASS
            rgb = tuple(round(c * 255) for c in mat.diffuse_color[:3])
            finish = {
                STONE: 0,
                WOOD: 85,
                CEDAR: 85,
                BEAM: 85,
                CAST: 170,
                EDGE: 170,
                SHADE: 170,
            }.get(mat.name, 255)
            indices = []
            for i in f.vertices:
                x, y, h = mesh.vertices[i].co
                key = tuple(round(v * SCALE) for v in (x, h, -y)) + rgb + (finish,)
                if glass or key not in lookup:
                    lookup[key] = len(vertices)
                    vertices.append(key)
                indices.append(lookup[key])
            if glass:
                assert len(indices) == 4
                panes += 1
            polygons.extend(indices[:3])
            if len(indices) == 4:
                polygons.extend([indices[0], indices[2], indices[3]])
        v = view(
            b"".join(struct.pack("<3hxx4B", *p) for p in vertices),
            byteStride=12,
            target=34962,
        )
        pos = accessor(
            v,
            "VEC3",
            5122,
            len(vertices),
            min=[min(a) for a in list(zip(*vertices))[:3]],
            max=[max(a) for a in list(zip(*vertices))[:3]],
        )
        color = accessor(v, "VEC4", 5121, len(vertices), byteOffset=8, normalized=True)
        ind = view(struct.pack("<%dH" % len(polygons), *polygons), target=34963)
        primitive = dict(
            attributes=dict(POSITION=pos, COLOR_0=color),
            indices=accessor(ind, "SCALAR", 5123, len(polygons)),
        )
        name = feature["model"]
        nodes.append(
            dict(
                name=name,
                mesh=len(meshes),
                scale=[1 / SCALE] * 3,
                translation=[round(obj.location.x), 0, round(-obj.location.y)],
            )
        )
        meshes.append(
            dict(
                name=name,
                primitives=[primitive],
                extras=dict(panes=panes, outline=feature["path"]),
            )
        )
        print(
            name,
            len(vertices),
            "vertices",
            len(polygons) // 3,
            "triangles",
            panes,
            "panes",
        )
    ext = ["KHR_mesh_quantization"]
    data = dict(
        asset=dict(
            version="2.0",
            generator="Blender 4.3 / Open Ski Maps",
            copyright="OpenStreetMap contributors, ODbL 1.0. See lodges.json for footprint sources.",
        ),
        extensionsRequired=ext,
        extensionsUsed=ext,
        scene=0,
        scenes=[dict(nodes=list(range(len(nodes))))],
        nodes=nodes,
        meshes=meshes,
        accessors=accessors,
        bufferViews=views,
        buffers=[dict(byteLength=len(blob))],
    )
    header = json.dumps(data, separators=(",", ":")).encode()
    header += b" " * (-len(header) % 4)
    output.write_bytes(
        struct.pack(
            "<4sIII4s", b"glTF", 2, 28 + len(header) + len(blob), len(header), b"JSON"
        )
        + header
        + struct.pack("<I4s", len(blob), b"BIN\0")
        + blob
    )


def main(source, output):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    layer = json.loads(source.read_text())
    lodges = {f["id"]: f for f in layer["lodges"]}
    objects = []
    for b in layer["buildings"]:
        if "model" in b:
            lodge = lodges[b["model"]]
            angle, design = DESIGNS[lodge["name"]]
            model = Building(b["path"], lodge["point"], angle)
            design(model)
            objects.append((model.mesh(b["model"]), b))
    export(objects, output)


main(*map(Path, sys.argv[-2:]))
