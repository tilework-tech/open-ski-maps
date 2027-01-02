"""Blender 4.5.9: blender -b -t 2 --factory-startup -P tools/bake-boughs.py

Orthographic Cycles bake. Four sprays, in UV order from bottom left.
R snow coverage, G needle value, B occlusion and pillow relief, A silhouette.
The map supplies the palette, including alpenglow and night illumination.
"""
from pathlib import Path
from math import sin, cos, pi, sqrt
from random import Random

import bpy

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
rng = Random(726)
rand = rng.uniform
verts, faces, colors = [], [], []


def point(x, y, z, snow, pigment, light):
    verts.append((x + ox, y + oy, z))
    colors.append((snow, pigment, light, 1))
    return len(verts) - 1


def tuft(x, y, dx, dy, width, z, value):
    """A drooping lance with a raised midrib and a tapered point."""
    for i, radius in enumerate((.38, 1, .68, .02)):
        t = i / 3
        for j in (-1, 0, 1):
            across = radius * j * width / sqrt(dx*dx + dy*dy)
            k = point(x + t*dx - across*dy, y + dy*t*(.6+.4*t) + across*dx,
                      z + .02*t - .006*abs(j), 0, value + .15*t - .08*abs(j),
                      .46 + .38*t - .10*j + .09*(1-abs(j)))
            if i and j > -1:
                faces.append((k-4, k-3, k, k-1))


def pillow(x, y, rx, ry, z, angle):
    """Overlapping, slightly scalloped snow lobes, with a shaded undercut."""
    n = 24
    for i, r in enumerate((.002, .45, .76, .9, .98, 1)):
        for j in range(n):
            a = 2*pi*j/n
            wave = 1 + .16*sin(3*a+x*20) + .078*cos(5*a-y*30) + .026*cos(9*a)
            u, v = rx*r*cos(a)*wave, ry*r*sin(a)*wave
            nz = sqrt(1-r*r)
            # A soft shoulder around the cap, with a darker lip and a small
            # offset between adjacent lobes. Keep the silhouette independent.
            light = .48 + .46*nz + .30*v/ry - .09*u/rx + .035*sin(a*3 + x*41)*r
            k = point(x + u*cos(angle)-v*sin(angle), y + v*cos(angle)+u*sin(angle),
                      z + .08*nz, .98 - .28*r**6, .8, light)
            if i:
                prev = k - 1 if j else k + n - 1
                faces.append((prev-n, k-n, k, prev))


for tile in range(4):
    ox, oy = tile % 2 - .5, tile // 2 - .5
    for row in range(6):
        y = .405 - row*.099
        w = (.28 + .084*sin(row*.76)) * (1 if tile != 1 else .88)
        for side in (-1, 1):
            dx = side*w*rand(.81, 1)
            dy = -rand(.14, .213)
            z = row*.031
            pigment = rand(.29, .54)
            tuft(0, y, dx, dy, .075, z, pigment)
            for j in range(10):
                t = j*.096
                x = t*dx
                yy = y+t*dy
                vx, vy = side*rand(.02, .096), -rand(.078, .186)
                tuft(x, yy, vx, vy, rand(.017, .044), z+.012, pigment+rand(-.04,.14))
                for k in range(4):
                    tuft(x+vx*.45, yy+vy*.45, vx*rand(.1, .93), vy*rand(.36,.78),
                         rand(.003, .011), z+.016+k*.001, pigment+rand(.02,.25))
    for row in range(4):
        y = .31 - row*.127
        w = .29 - .012*row
        for side in (-1, 1):
            for j in range(3):
                if j and rng.random() < (.37 if tile == 1 else .16):
                    continue
                x = side*j*w/3 + rand(-.05,.05)
                size = (.98, .72, .89, .62)[tile] * rand(.78,1.16)
                pillow(x, y-abs(x)*.53+rand(-.04,.04), .157*size, .082*size,
                       .43-row*.025-j*.006, -side*rand(-.22,.44))

mesh = bpy.data.meshes.new("Needles and snow")
mesh.from_pydata(verts, [], faces)
paint = mesh.color_attributes.new(name="Paint", type='FLOAT_COLOR', domain='POINT')
paint.data.foreach_set("color", [v for c in colors for v in c])
obj = bpy.data.objects.new("Sprays", mesh)
scene.collection.objects.link(obj)
mat = bpy.data.materials.new("Pigment")
mat.use_nodes = True
nodes, links = mat.node_tree.nodes, mat.node_tree.links
color = nodes.new("ShaderNodeVertexColor")
color.layer_name = "Paint"
emission = nodes.new("ShaderNodeEmission")
links.new(color.outputs[0], emission.inputs[0])
links.new(emission.outputs[0], nodes.get("Material Output").inputs[0])
mesh.materials.append(mat)
bpy.ops.object.camera_add(location=(0, 0, 3))
camera = scene.camera = bpy.context.object
camera.data.type = 'ORTHO'
camera.data.ortho_scale = 2
scene.render.engine = 'CYCLES'
scene.cycles.samples = 6
scene.cycles.use_denoising = False
scene.render.film_transparent = True
scene.view_settings.view_transform = 'Raw'
scene.render.resolution_x = scene.render.resolution_y = 384
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = 'WEBP'
scene.render.image_settings.color_mode = 'RGBA'
scene.render.image_settings.quality = 95
scene.render.filepath = str(Path(__file__).resolve().parents[1] / "engine/astra/sprays.webp")
bpy.ops.render.render(write_still=True)
