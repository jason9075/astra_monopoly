"""Generate the cute low-poly prop set for the main screen.

Run headless:
    blender -b --factory-startup -P tools/blender/build_props.py -- config/models/props [preview.png]

Every asset is built at the origin standing on Z=0 (Blender Z-up, front = -Y), exported as GLB
(glTF converts to Y-up, front = +Z, which faces the main-screen camera).

Material names matter at runtime:
  Body  -> tinted with the team colour (villager)
  Hair  -> tinted per player
  Roof  -> tinted with the owning team's colour (houses)
"""
import math
import os
import random
import sys

import bmesh
import bpy

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
OUT = os.path.abspath(argv[0] if argv else "config/models/props")
PREVIEW = os.path.abspath(argv[1]) if len(argv) > 1 else None
os.makedirs(OUT, exist_ok=True)
random.seed(7)

# ---------------------------------------------------------------- palette (soft, pastel, AC-ish)
PAL = {
    "Trunk": (0.45, 0.30, 0.20), "Leaf": (0.40, 0.72, 0.36), "LeafLight": (0.55, 0.82, 0.42),
    "Pine": (0.25, 0.55, 0.38), "Apple": (0.92, 0.30, 0.28), "Orange": (0.98, 0.62, 0.20),
    "Rock": (0.62, 0.62, 0.66), "Stem": (0.35, 0.65, 0.30), "Center": (1.0, 0.82, 0.25),
    "PetalPink": (1.0, 0.62, 0.75), "PetalYellow": (1.0, 0.88, 0.35), "PetalWhite": (0.98, 0.97, 0.94),
    "PetalBlue": (0.55, 0.70, 1.0), "MushCap": (0.90, 0.30, 0.30), "MushStem": (0.97, 0.93, 0.85),
    "Dot": (1.0, 1.0, 1.0), "Wood": (0.72, 0.52, 0.34), "Cloud": (1.0, 1.0, 1.0),
    "Wall": (0.98, 0.93, 0.82), "Roof": (0.85, 0.35, 0.30), "Door": (0.55, 0.36, 0.22),
    "Window": (0.62, 0.85, 0.98), "Brick": (0.80, 0.50, 0.40), "Gold": (1.0, 0.80, 0.20),
    "Tech": (0.45, 0.62, 0.95), "TechDark": (0.25, 0.32, 0.55), "Glow": (0.55, 1.0, 0.95),
    "Marble": (0.95, 0.95, 0.92), "Hull": (0.30, 0.45, 0.70), "Cabin": (0.98, 0.98, 0.98),
    "Funnel": (0.92, 0.35, 0.30), "Mint": (0.62, 0.92, 0.78), "Glass": (0.78, 0.95, 0.92),
    "Awning1": (0.98, 0.45, 0.35), "Awning2": (1.0, 0.97, 0.90), "Lantern": (0.95, 0.25, 0.22),
    "Counter": (0.80, 0.58, 0.38), "Flag": (1.0, 0.80, 0.20), "Arch": (0.98, 0.98, 0.95),
    "Mystery": (1.0, 0.78, 0.20), "Mark": (1.0, 1.0, 1.0), "Star": (1.0, 0.85, 0.30),
    "Jail": (0.55, 0.58, 0.66), "Bars": (0.30, 0.30, 0.35), "Hosp": (0.97, 0.98, 1.0),
    "Cross": (0.92, 0.28, 0.30), "Lamp": (0.30, 0.32, 0.36), "Bulb": (1.0, 0.95, 0.70),
    "Skin": (1.0, 0.86, 0.72), "Body": (0.40, 0.60, 0.95), "Hair": (0.45, 0.30, 0.22),
    "Eye": (0.10, 0.08, 0.08), "Cheek": (1.0, 0.62, 0.62), "Shoe": (0.35, 0.25, 0.20),
}


def _lin(hexcol):
    c = [int(hexcol[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in c)


PAL.update({
    "Brand": _lin("#4425cd"),      # astra indigo (from the logo)
    "GoFace": _lin("#0f62cb"),     # GoFace button blue
    "GoNavy": _lin("#1d2b4a"),     # kiosk screen
    "ScanLine": _lin("#6fd3ff"),   # face-scan frame / glow
    "Plinth": _lin("#f5f8fd"),     # GoFace light background
})
_mats = {}


def mat(name):
    if name in _mats:
        return _mats[name]
    m = bpy.data.materials.new(name)
    try:
        m.use_nodes = True  # always on in Blender 5.x; harmless where it still exists
    except Exception:
        pass
    col = (*PAL[name], 1.0)
    m.diffuse_color = col
    nt = m.node_tree
    bsdf = next((n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"), None)
    if bsdf is None:
        bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
        out = next((n for n in nt.nodes if n.type == "OUTPUT_MATERIAL"), None) or nt.nodes.new("ShaderNodeOutputMaterial")
        nt.links.new(bsdf.outputs[0], out.inputs[0])
    bsdf.inputs["Base Color"].default_value = col
    bsdf.inputs["Roughness"].default_value = 0.8
    if name in ("Glow", "Bulb", "ScanLine"):
        for key in ("Emission Color", "Emission"):
            if key in bsdf.inputs:
                bsdf.inputs[key].default_value = col
                break
        if "Emission Strength" in bsdf.inputs:
            bsdf.inputs["Emission Strength"].default_value = 1.5
    _mats[name] = m
    return m


# ---------------------------------------------------------------- primitive helpers
def _finish(o, material, smooth, name):
    o.data.materials.clear()
    o.data.materials.append(mat(material))
    if name:
        o.name = name
    if smooth:
        for p in o.data.polygons:
            p.use_smooth = True
    _built.append(o)
    return o


def sphere(r, loc, material, scale=(1, 1, 1), seg=16, rings=10, smooth=True, name=None):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=seg, ring_count=rings, radius=r, location=loc)
    o = bpy.context.active_object
    o.scale = scale
    return _finish(o, material, smooth, name)


def ico(r, loc, material, sub=2, scale=(1, 1, 1), jitter=0.0, smooth=True):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=sub, radius=r, location=loc)
    o = bpy.context.active_object
    o.scale = scale
    if jitter:
        for v in o.data.vertices:
            v.co *= 1 + random.uniform(-jitter, jitter)
    return _finish(o, material, smooth, None)


def cyl(r, depth, loc, material, verts=12, rot=(0, 0, 0), smooth=False, r2=None):
    if r2 is None:
        bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=depth, location=loc, rotation=rot)
    else:
        bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r, radius2=r2, depth=depth, location=loc, rotation=rot)
    return _finish(bpy.context.active_object, material, smooth, None)


def cone(r, depth, loc, material, verts=12, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r, radius2=0, depth=depth, location=loc, rotation=rot)
    return _finish(bpy.context.active_object, material, False, None)


def box(size, loc, material, bevel=0.0, rot=(0, 0, 0), name=None):
    """size = (x, y, z) full extents; a bevel modifier makes everything soft and toy-like."""
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc, rotation=rot)
    o = bpy.context.active_object
    o.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bevel:
        m = o.modifiers.new("Bevel", "BEVEL")
        m.width = bevel
        m.segments = 3
        m.limit_method = "NONE"
    o = _finish(o, material, False, name)
    if bevel:
        try:
            bpy.ops.object.shade_smooth_by_angle(angle=math.radians(40))
        except Exception:
            pass
    return o


def torus(R, r, loc, material, rot=(0, 0, 0), arc_half=False):
    bpy.ops.mesh.primitive_torus_add(major_radius=R, minor_radius=r, major_segments=24, minor_segments=8, location=loc, rotation=rot)
    o = bpy.context.active_object
    if arc_half:  # keep only the upper half (an arch)
        bm = bmesh.new()
        bm.from_mesh(o.data)
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.y < -1e-4], context="VERTS")
        bm.to_mesh(o.data)
        bm.free()
    return _finish(o, material, True, None)


def prism(points2d, depth, loc, material, rot=(0, 0, 0)):
    """Extrude a 2D outline (in XZ plane) along Y by depth."""
    me = bpy.data.meshes.new("prism")
    n = len(points2d)
    verts = [(x, -depth / 2, z) for x, z in points2d] + [(x, depth / 2, z) for x, z in points2d]
    faces = [list(range(n))[::-1], list(range(n, 2 * n))]
    faces += [[i, (i + 1) % n, n + (i + 1) % n, n + i] for i in range(n)]
    me.from_pydata(verts, [], faces)
    me.update()
    o = bpy.data.objects.new("prism", me)
    bpy.context.collection.objects.link(o)
    o.location = loc
    o.rotation_euler = rot
    return _finish(o, material, False, None)


def star_mesh(R, r, depth, loc, material, points=5):
    pts = []
    for i in range(points * 2):
        a = math.pi / 2 + i * math.pi / points
        rad = R if i % 2 == 0 else r
        pts.append((math.cos(a) * rad, math.sin(a) * rad))
    o = prism(pts, depth, loc, material)
    m = o.modifiers.new("Bevel", "BEVEL")
    m.width = depth * 0.35
    m.segments = 2
    return o


def text_mesh(body, size, depth, loc, material, rot=(math.pi / 2, 0, 0)):
    bpy.ops.object.text_add(location=loc, rotation=rot)
    t = bpy.context.active_object
    t.data.body = body
    t.data.size = size
    t.data.extrude = depth
    t.data.bevel_depth = depth * 0.3
    t.data.bevel_resolution = 1
    t.data.resolution_u = 3
    t.data.align_x = "CENTER"
    t.data.align_y = "CENTER"
    bpy.ops.object.convert(target="MESH")
    return _finish(bpy.context.active_object, material, False, None)


# ---------------------------------------------------------------- asset registry
_built = []
ASSETS = {}


def asset(fn):
    ASSETS[fn.__name__] = fn
    return fn


@asset
def tree_round():
    cyl(0.09, 0.6, (0, 0, 0.3), "Trunk", verts=8, r2=0.06)
    ico(0.42, (0, 0, 0.85), "Leaf", sub=2, scale=(1, 1, 0.9), jitter=0.04)
    ico(0.30, (0.25, 0.05, 0.75), "LeafLight", sub=2, jitter=0.05)
    ico(0.28, (-0.22, -0.08, 0.78), "Leaf", sub=2, jitter=0.05)
    ico(0.26, (0.0, 0.0, 1.17), "LeafLight", sub=2, jitter=0.05)


@asset
def tree_fruit():
    cyl(0.1, 0.6, (0, 0, 0.3), "Trunk", verts=8, r2=0.07)
    ico(0.5, (0, 0, 0.95), "Leaf", sub=2, scale=(1, 1, 0.85), jitter=0.04)
    for a in range(5):
        ang = a * 2 * math.pi / 5 + 0.3
        sphere(0.07, (math.cos(ang) * 0.42, math.sin(ang) * 0.42, 0.85 + (a % 2) * 0.15), "Apple" if a % 2 else "Orange", seg=10, rings=6)


@asset
def tree_pine():
    cyl(0.08, 0.35, (0, 0, 0.17), "Trunk", verts=8)
    for i, (r, z) in enumerate([(0.45, 0.55), (0.36, 0.85), (0.25, 1.1)]):
        c = cone(r, 0.5, (0, 0, z), "Pine", verts=10)
        m = c.modifiers.new("Bevel", "BEVEL")
        m.width = 0.04
        m.segments = 2


@asset
def bush():
    for x, y, r in [(0, 0, 0.26), (0.22, 0.05, 0.2), (-0.2, 0.04, 0.19), (0.05, -0.12, 0.17)]:
        ico(r, (x, y, r * 0.8), "Leaf" if r > 0.2 else "LeafLight", sub=2, jitter=0.04)


def _flower(petal):
    cyl(0.018, 0.28, (0, 0, 0.14), "Stem", verts=6)
    sphere(0.06, (0, 0, 0.3), "Center", seg=10, rings=6)
    for i in range(5):
        a = i * 2 * math.pi / 5
        sphere(0.055, (math.cos(a) * 0.08, math.sin(a) * 0.08, 0.3), petal, scale=(1, 1, 0.5), seg=10, rings=6)
    sphere(0.05, (0.06, 0, 0.1), "Stem", scale=(1.6, 0.6, 0.3), seg=8, rings=4)


@asset
def flower_pink():
    _flower("PetalPink")


@asset
def flower_yellow():
    _flower("PetalYellow")


@asset
def flower_white():
    _flower("PetalWhite")


@asset
def flower_blue():
    _flower("PetalBlue")


@asset
def rock():
    ico(0.25, (0, 0, 0.12), "Rock", sub=1, scale=(1.2, 1, 0.65), jitter=0.12, smooth=False)


@asset
def mushroom():
    cyl(0.06, 0.18, (0, 0, 0.09), "MushStem", verts=10, r2=0.05, smooth=True)
    sphere(0.14, (0, 0, 0.18), "MushCap", scale=(1, 1, 0.7))
    for a in range(4):
        ang = a * math.pi / 2 + 0.4
        sphere(0.025, (math.cos(ang) * 0.1, math.sin(ang) * 0.1, 0.24), "Dot", seg=8, rings=4)


@asset
def fence():
    for x in (-0.35, 0, 0.35):
        box((0.07, 0.07, 0.4), (x, 0, 0.2), "Wood", bevel=0.015)
        cone(0.05, 0.06, (x, 0, 0.43), "Wood", verts=4, rot=(0, 0, math.pi / 4))
    for z in (0.15, 0.3):
        box((0.8, 0.04, 0.06), (0, 0, z), "Wood", bevel=0.01)


@asset
def lamp():
    cyl(0.04, 1.0, (0, 0, 0.5), "Lamp", verts=8)
    cyl(0.1, 0.06, (0, 0, 0.03), "Lamp", verts=10)
    sphere(0.11, (0, 0, 1.08), "Bulb")
    cone(0.13, 0.1, (0, 0, 1.2), "Lamp", verts=10)


@asset
def cloud():
    for x, y, z, r in [(0, 0, 0, 0.5), (0.5, 0.1, -0.08, 0.38), (-0.5, -0.05, -0.1, 0.36), (0.2, -0.1, 0.25, 0.32), (-0.25, 0.1, 0.2, 0.3)]:
        sphere(r, (x, y, z), "Cloud", scale=(1, 0.9, 0.75), seg=14, rings=8)


@asset
def villager():
    # little round villager: big head, tiny body, stubby feet
    for x in (-0.11, 0.11):
        sphere(0.08, (x, -0.02, 0.06), "Shoe", scale=(1, 1.3, 0.7))
    sphere(0.25, (0, 0, 0.32), "Body", scale=(1, 0.9, 1.05), name="Body")
    for x in (-0.25, 0.25):
        sphere(0.08, (x, 0, 0.36), "Body", scale=(0.8, 0.8, 1.2))
    sphere(0.36, (0, 0, 0.86), "Skin", seg=24, rings=16)
    # hair is a slightly larger sphere pushed back/up: it meets the face in one clean round hairline
    sphere(0.38, (0, 0.045, 0.93), "Hair", seg=24, rings=16, name="Hair")
    for x in (-0.12, 0.12):
        sphere(0.045, (x, -0.345, 0.84), "Eye", scale=(0.8, 0.5, 1.1), seg=10, rings=6)
        sphere(0.05, (x * 1.6, -0.3, 0.75), "Cheek", scale=(1, 0.4, 0.6), seg=10, rings=6)
    # sprout on top, a little AC charm
    cyl(0.012, 0.1, (0, 0.02, 1.32), "Stem", verts=6)
    sphere(0.05, (0.04, 0.02, 1.38), "LeafLight", scale=(1.4, 0.5, 0.6), seg=8, rings=4)


def _house(levels):
    w, d = 0.8, 0.7
    h = 0.45 * levels
    box((w, d, h), (0, 0, h / 2), "Wall", bevel=0.05)
    roof = prism([(-w / 2 - 0.1, 0), (w / 2 + 0.1, 0), (0, 0.38)], d + 0.16, (0, 0, h), "Roof")
    roof.name = "Roof"
    m = roof.modifiers.new("Bevel", "BEVEL")
    m.width = 0.03
    m.segments = 2
    box((0.18, 0.04, 0.28), (0, -d / 2 - 0.01, 0.14), "Door", bevel=0.02)
    sphere(0.02, (0.05, -d / 2 - 0.04, 0.14), "Gold", seg=8, rings=4)
    for lv in range(levels):
        for x in (-0.24, 0.24):
            if lv == 0 and abs(x) < 0.1:
                continue
            box((0.14, 0.04, 0.14), (x, -d / 2 - 0.01, 0.25 + lv * 0.45), "Window", bevel=0.015)
    if levels >= 2:
        box((0.12, 0.12, 0.3), (0.22, 0.12, h + 0.25), "Brick", bevel=0.01)
        for x in (-0.24, 0.24):
            box((0.2, 0.06, 0.06), (x, -d / 2 - 0.05, 0.62), "Wood", bevel=0.01)
            for k in (-0.05, 0.05):
                sphere(0.035, (x + k, -d / 2 - 0.05, 0.68), "PetalPink", seg=8, rings=4)


@asset
def house_lv1():
    _house(1)


@asset
def house_lv2():
    _house(2)


@asset
def house_lv3():
    _house(2)
    star_mesh(0.14, 0.06, 0.05, (0, 0, 1.38), "Gold")


@asset
def prop_tech():
    box((0.5, 0.5, 0.75), (0, 0, 0.375), "Tech", bevel=0.05)
    for z in (0.25, 0.45, 0.65):
        box((0.52, 0.52, 0.05), (0, 0, z), "TechDark", bevel=0.01)
    cyl(0.02, 0.3, (0, 0, 0.9), "TechDark", verts=6)
    sphere(0.06, (0, 0, 1.07), "Glow")


@asset
def prop_fin():
    box((0.7, 0.5, 0.08), (0, 0, 0.04), "Marble", bevel=0.02)
    for x in (-0.24, -0.08, 0.08, 0.24):
        cyl(0.045, 0.42, (x, -0.12, 0.29), "Marble", verts=10, smooth=True)
    box((0.62, 0.42, 0.42), (0, 0.06, 0.29), "Wall", bevel=0.02)
    prism([(-0.4, 0), (0.4, 0), (0, 0.2)], 0.56, (0, 0, 0.5), "Marble")
    cyl(0.12, 0.04, (0, 0, 0.88), "Gold", verts=20, rot=(math.pi / 2, 0, 0), smooth=True)


@asset
def prop_ship():
    box((0.85, 0.36, 0.2), (0, 0, 0.12), "Hull", bevel=0.08)
    box((0.3, 0.26, 0.2), (-0.12, 0, 0.32), "Cabin", bevel=0.04)
    for x in (-0.2, -0.05):
        box((0.06, 0.02, 0.06), (x, -0.14, 0.34), "Window", bevel=0.01)
    cyl(0.06, 0.22, (0.16, 0, 0.36), "Funnel", verts=12, smooth=True)
    for i, x in enumerate((0.25, 0.37)):
        box((0.1, 0.24, 0.1), (x, 0, 0.27), "Apple" if i else "PetalBlue", bevel=0.01)


@asset
def prop_bio():
    cyl(0.32, 0.08, (0, 0, 0.04), "Wall", verts=20, smooth=True)
    sphere(0.3, (0, 0, 0.08), "Glass", scale=(1, 1, 0.9))
    for i in range(6):  # a little DNA helix inside
        a = i * math.pi / 3
        sphere(0.035, (math.cos(a) * 0.08, math.sin(a) * 0.08, 0.12 + i * 0.05), "Mint" if i % 2 else "PetalPink", seg=8, rings=4)
    cyl(0.05, 0.28, (0.36, 0, 0.14), "Glass", verts=10, smooth=True)
    sphere(0.05, (0.36, 0, 0.06), "Mint", seg=10, rings=6)


@asset
def prop_tour():
    box((0.62, 0.36, 0.3), (0, 0, 0.15), "Counter", bevel=0.03)
    for x in (-0.28, 0.28):
        cyl(0.025, 0.55, (x, 0.12, 0.55), "Wood", verts=6)
    for i in range(6):
        x = -0.3 + i * 0.12
        box((0.12, 0.4, 0.04), (x, 0, 0.85), "Awning1" if i % 2 == 0 else "Awning2", bevel=0.01, rot=(0.25, 0, 0))
    for x in (-0.22, 0.22):
        sphere(0.07, (x, -0.2, 0.68), "Lantern", scale=(1, 1, 1.2))
    sphere(0.05, (0, -0.1, 0.34), "Orange", seg=10, rings=6)


@asset
def start_arch():
    for x in (-0.6, 0.6):
        cyl(0.07, 1.0, (x, 0, 0.5), "Arch", verts=10, smooth=True)
    torus(0.6, 0.07, (0, 0, 1.0), "Arch", rot=(math.pi / 2, 0, 0), arc_half=True)
    cyl(0.015, 0.4, (0, 0, 1.78), "Lamp", verts=6)
    prism([(0, 0), (0.3, 0.1), (0, 0.2)], 0.02, (0.0, 0, 1.78), "Flag")


@asset
def event_block():
    box((0.5, 0.5, 0.5), (0, 0, 0.45), "Mystery", bevel=0.07)
    text_mesh("?", 0.42, 0.03, (0, -0.27, 0.45), "Mark")


@asset
def game_star():
    o = star_mesh(0.3, 0.13, 0.12, (0, 0, 0.55), "Star")
    o.rotation_euler = (math.pi / 2, 0, 0)


@asset
def jail():
    box((1.1, 0.8, 0.7), (0, 0, 0.35), "Jail", bevel=0.05)
    prism([(-0.65, 0), (0.65, 0), (0, 0.25)], 0.9, (0, 0, 0.7), "Bars")
    box((0.5, 0.04, 0.35), (0, -0.41, 0.35), "Window", bevel=0.01)
    for x in (-0.18, -0.06, 0.06, 0.18):
        cyl(0.018, 0.36, (x, -0.44, 0.35), "Bars", verts=6)


@asset
def hospital():
    box((1.1, 0.8, 0.8), (0, 0, 0.4), "Hosp", bevel=0.05)
    box((0.3, 0.04, 0.1), (0, -0.42, 0.6), "Cross", bevel=0.01)
    box((0.1, 0.04, 0.3), (0, -0.42, 0.6), "Cross", bevel=0.01)
    box((0.25, 0.04, 0.3), (0, -0.42, 0.15), "Window", bevel=0.02)
    for x in (-0.38, 0.38):
        box((0.16, 0.04, 0.16), (x, -0.42, 0.5), "Window", bevel=0.01)


HERE = os.path.dirname(os.path.abspath(__file__))


def logo_curve(height, depth, loc, material):
    """Extrude the traced astra logo (tools/blender/astra_logo_contours.json) standing upright."""
    import json
    data = json.load(open(os.path.join(HERE, "astra_logo_contours.json")))
    cu = bpy.data.curves.new("astra_logo", "CURVE")
    cu.dimensions = "2D"
    cu.fill_mode = "BOTH"
    cu.extrude = depth / 2
    cu.bevel_depth = depth * 0.12
    cu.bevel_resolution = 2
    for loop in data["loops"]:
        sp = cu.splines.new("POLY")
        sp.points.add(len(loop) - 1)
        for p, (x, y) in zip(sp.points, loop):
            p.co = (x * height, y * height, 0, 1)
        sp.use_cyclic_u = True
    o = bpy.data.objects.new("AstraLogo", cu)
    bpy.context.collection.objects.link(o)
    o.location = loc
    o.rotation_euler = (math.pi / 2, 0, 0)
    bpy.ops.object.select_all(action="DESELECT")
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.convert(target="MESH")
    o = bpy.context.active_object
    return _finish(o, material, False, "AstraLogo"), data["width"] * height


@asset
def astra_logo():
    """Brand centrepiece: the astra wordmark on a soft grassy mound with a white plinth."""
    _, w = logo_curve(1.0, 0.22, (0, 0, 0.55), "Brand")
    ico(1.0, (0, 0.1, -0.55), "Leaf", sub=3, scale=(w * 0.62, 1.4, 0.75), jitter=0.015)
    box((w + 0.5, 0.6, 0.25), (0, 0.05, 0.3), "Plinth", bevel=0.1)
    for x in (-w / 2 - 0.15, w / 2 + 0.15):
        _flower("PetalPink" if x < 0 else "PetalYellow")
        for o in _built[-8:]:
            o.location.x += x
            o.location.y -= 0.45
            o.location.z += 0.05


@asset
def goface_gate():
    """Start tile: a GoFace face-recognition kiosk — passing start = clocking in for salary."""
    # kiosk pillar + tablet
    box((0.24, 0.2, 1.0), (0, 0.05, 0.5), "Plinth", bevel=0.06)
    box((0.62, 0.08, 0.78), (0, -0.04, 1.25), "GoFace", bevel=0.05)
    box((0.52, 0.04, 0.6), (0, -0.09, 1.22), "GoNavy", bevel=0.03)
    # face-scan frame corners
    for sx in (-1, 1):
        for sz in (-1, 1):
            cx, cz = sx * 0.18, 1.22 + sz * 0.22
            box((0.09, 0.02, 0.02), (cx - sx * 0.035, -0.115, cz), "ScanLine")
            box((0.02, 0.02, 0.09), (cx, -0.115, cz - sz * 0.035), "ScanLine")
    # smiley
    for x in (-0.06, 0.06):
        sphere(0.025, (x, -0.115, 1.27), "ScanLine", scale=(1, 0.4, 1.3), seg=8, rings=4)
    # kept half of the torus is local +Y; rotating -90deg about X points it down = a smile
    torus(0.07, 0.014, (0, -0.115, 1.22), "ScanLine", rot=(-math.pi / 2, 0, 0), arc_half=True)
    text_mesh("GoFace", 0.12, 0.015, (0, -0.1, 1.58), "Plinth")
    # turnstile wings on both sides
    for x in (-0.75, 0.75):
        box((0.16, 0.5, 0.75), (x, 0.0, 0.375), "Plinth", bevel=0.06)
        box((0.36, 0.04, 0.22), (x - 0.24 * (1 if x > 0 else -1), -0.05, 0.6), "Glass", bevel=0.02)
        box((0.17, 0.51, 0.04), (x, 0.0, 0.76), "GoFace", bevel=0.015)


# ---------------------------------------------------------------- build + export
def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    _mats.clear()


def export(name):
    bpy.ops.object.select_all(action="DESELECT")
    for o in _built:
        o.select_set(True)
    bpy.context.view_layer.objects.active = _built[0]
    path = os.path.join(OUT, f"{name}.glb")
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_apply=True, export_yup=True)
    return path


def main():
    reset_scene()
    layout = []
    only = [x for x in os.environ.get("ONLY", "").split(",") if x]
    for i, (name, fn) in enumerate(ASSETS.items()):
        if only and name not in only:
            continue
        _built.clear()
        fn()
        path = export(name)
        tris = sum(len(p.vertices) - 2 for o in _built if o.type == "MESH" for p in o.data.polygons)
        print(f"[props] {name:14s} objects={len(_built):2d} ~tris={tris:5d} -> {os.path.relpath(path)}")
        layout.append(list(_built))
    if PREVIEW:
        render_preview(layout)


def render_preview(layout):
    cols = 6
    for i, objs in enumerate(layout):
        dx, dy = (i % cols) * 1.8, (i // cols) * 1.8
        for o in objs:
            o.location.x += dx
            o.location.y += dy
    scene = bpy.context.scene
    cx = min(len(layout), cols) * 0.9 - 0.9
    dist = 9 if len(layout) > 4 else 5
    bpy.ops.object.camera_add(location=(cx, -dist, dist * 0.55), rotation=(math.radians(68), 0, 0))
    scene.camera = bpy.context.active_object
    scene.camera.data.lens = 28
    bpy.ops.object.light_add(type="SUN", rotation=(math.radians(40), math.radians(15), 0))
    scene.render.engine = "BLENDER_WORKBENCH"
    scene.display.shading.light = "STUDIO"
    scene.display.shading.color_type = "MATERIAL"
    scene.display.shading.show_shadows = True
    scene.render.resolution_x, scene.render.resolution_y = 1400, 900
    scene.render.filepath = PREVIEW
    bpy.ops.render.render(write_still=True)
    print(f"[props] preview -> {PREVIEW}")


main()
