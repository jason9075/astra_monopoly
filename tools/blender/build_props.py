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
PAL.update({
    "Sage": _lin("#9fc3a0"), "Teal": _lin("#5f9e8c"), "Cream": _lin("#efe3c6"), "Slate": _lin("#5d6570"),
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
    # the end caps' winding depends on the outline direction; make every face point outward,
    # otherwise a cap is back-face culled and you see the coplanar wall-top / roof-bottom inside (z-fighting)
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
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


PAL.update({
    "HouseWall": _lin("#f7ecd8"), "HouseTrim": _lin("#fffaf0"), "HouseRoof": _lin("#d9674f"), "RoofRidge": _lin("#b4503d"),
    "Shutter": _lin("#8fb59b"), "Stone": _lin("#cfc6b8"), "HouseDoor": _lin("#8a5a3b"), "Glass2": _lin("#a9dcf2"),
})


def _place(build, loc, rotz=0.0):
    """Build a detail at the origin (wall plane y=0, sticking out toward -Y), then rotate about Z and move it."""
    import mathutils
    n = len(_built)
    build()
    bpy.context.view_layer.update()
    M = mathutils.Matrix.Translation(loc) @ mathutils.Matrix.Rotation(rotz, 4, "Z")
    for o in _built[n:]:
        o.matrix_world = M @ o.matrix_world


def _window(flowers=False):
    w, h = 0.15, 0.16
    box((w, 0.02, h), (0, -0.006, 0), "Glass2")                                   # pane, just proud of the wall
    for x in (-w / 2, w / 2):
        box((0.025, 0.03, h + 0.025), (x, -0.012, 0), "HouseTrim")                 # frame sides
    for z in (-h / 2, h / 2):
        box((w + 0.025, 0.03, 0.025), (0, -0.012, z), "HouseTrim")                 # frame top / bottom
    box((0.012, 0.026, h), (0, -0.014, 0), "HouseTrim")                            # mullions
    box((w, 0.026, 0.012), (0, -0.014, 0), "HouseTrim")
    for x in (-w / 2 - 0.045, w / 2 + 0.045):
        box((0.05, 0.018, h + 0.01), (x, -0.009, 0), "Shutter", bevel=0.006)       # shutters
    box((w + 0.06, 0.05, 0.022), (0, -0.025, -h / 2 - 0.02), "HouseTrim")         # sill
    if flowers:
        box((w + 0.04, 0.06, 0.05), (0, -0.05, -h / 2 - 0.055), "Wood", bevel=0.008)
        for i, x in enumerate((-0.06, -0.02, 0.02, 0.06)):
            sphere(0.024, (x, -0.055, -h / 2 - 0.02), ("PetalPink", "PetalYellow", "PetalWhite", "PetalPink")[i], seg=8, rings=5)
            sphere(0.02, (x + 0.02, -0.06, -h / 2 - 0.03), "Leaf", seg=6, rings=4)


def _door():
    box((0.2, 0.02, 0.3), (0, -0.006, 0.15), "HouseDoor", bevel=0.01)
    for x in (-0.11, 0.11):
        box((0.025, 0.035, 0.33), (x, -0.014, 0.165), "HouseTrim")
    box((0.245, 0.035, 0.03), (0, -0.014, 0.33), "HouseTrim")
    for z in (0.08, 0.2):                                                          # door panels
        box((0.13, 0.012, 0.08), (0, -0.018, z), "RoofRidge", bevel=0.004)
    sphere(0.016, (0.06, -0.03, 0.15), "Gold", seg=8, rings=5)                     # knob
    box((0.3, 0.12, 0.025), (0, -0.07, 0.41), "HouseRoof", bevel=0.01, rot=(math.radians(-12), 0, 0))  # canopy
    cyl(0.02, 0.05, (0.15, -0.03, 0.31), "Lamp", verts=8)                         # porch light
    sphere(0.022, (0.15, -0.03, 0.28), "Bulb", seg=8, rings=5)
    box((0.3, 0.12, 0.04), (0, -0.07, -0.02), "Stone", bevel=0.01)                # step


def _house(levels, tower=False):
    """Generic cottage (all teams share it; the tile floor shows the owner). Front faces -Y."""
    w, d, fh = 0.78, 0.62, 0.42
    h = fh * levels
    base = 0.06
    box((w + 0.08, d + 0.08, base), (0, 0, base / 2), "Stone", bevel=0.015)        # foundation
    box((w, d, h), (0, 0, base + h / 2), "HouseWall", bevel=0.02)
    for x in (-w / 2, w / 2):                                                      # corner boards
        for y in (-d / 2, d / 2):
            box((0.045, 0.045, h), (x, y, base + h / 2), "HouseTrim")
    for lv in range(1, levels):                                                    # floor band
        box((w + 0.03, d + 0.03, 0.035), (0, 0, base + lv * fh), "HouseTrim")
    box((w + 0.04, d + 0.04, 0.04), (0, 0, base + h), "HouseTrim")               # eave band
    # gable roof with overhang, a ridge cap along the top
    roof = prism([(-w / 2 - 0.12, 0), (w / 2 + 0.12, 0), (0, 0.4)], d + 0.2, (0, 0, base + h + 0.02), "HouseRoof")
    m = roof.modifiers.new("Bevel", "BEVEL")
    m.width = 0.02
    m.segments = 2
    cyl(0.035, d + 0.18, (0, 0, base + h + 0.42), "RoofRidge", verts=10, rot=(math.pi / 2, 0, 0), smooth=True)
    _place(lambda: _window(), (0, -d / 2 - 0.12, base + h + 0.16))                 # attic window in the gable
    # chimney
    box((0.13, 0.13, 0.36), (w / 2 - 0.2, d / 2 - 0.2, base + h + 0.3), "Brick", bevel=0.01)
    box((0.17, 0.17, 0.04), (w / 2 - 0.2, d / 2 - 0.2, base + h + 0.49), "Stone", bevel=0.008)
    fy = -d / 2
    _place(_door, (-0.12 if levels == 1 else 0, fy, base))
    if levels == 1:
        _place(lambda: _window(True), (0.2, fy, base + 0.24))
    else:
        for x in (-0.22, 0.22):
            _place(lambda: _window(True), (x, fy, base + 0.24))
    for lv in range(1, levels):
        z = base + lv * fh + 0.22
        for x in (-0.22, 0.22):
            _place(lambda: _window(), (x, fy, z))
        # little balcony on the upper floor
        box((0.36, 0.14, 0.03), (0, fy - 0.07, base + lv * fh + 0.02), "HouseTrim", bevel=0.008)
        for k in range(7):
            cyl(0.008, 0.11, (-0.16 + k * 0.053, fy - 0.135, base + lv * fh + 0.09), "HouseTrim", verts=6)
        box((0.36, 0.02, 0.02), (0, fy - 0.135, base + lv * fh + 0.15), "HouseTrim")
        _place(lambda: _window(), (0, fy, z))
    for side in (-1, 1):                                                           # side windows on every floor
        for lv in range(levels):
            _place(lambda: _window(), (side * w / 2, 0, base + lv * fh + 0.24), rotz=-side * math.pi / 2)
    for x in (-0.36, 0.36):                                                        # shrubs by the door
        ico(0.07, (x, fy - 0.08, base + 0.04), "Leaf", sub=1, jitter=0.08)
    if tower:
        tx, ty = w / 2 + 0.06, -d / 2 + 0.08
        cyl(0.16, h + 0.3, (tx, ty, base + (h + 0.3) / 2), "HouseWall", verts=20, smooth=True)
        cyl(0.17, 0.035, (tx, ty, base + h + 0.3), "HouseTrim", verts=20, smooth=True)
        cyl(0.2, 0.42, (tx, ty, base + h + 0.52), "HouseRoof", verts=20, r2=0.0, smooth=True)
        _place(lambda: _window(), (tx, ty - 0.16, base + h * 0.6), 0)
        cyl(0.008, 0.16, (tx, ty, base + h + 0.8), "Lamp", verts=6)
        star_mesh(0.07, 0.03, 0.025, (tx, ty, base + h + 0.92), "Gold")


@asset
def house_lv1():
    _house(1)


@asset
def house_lv2():
    _house(2)


@asset
def house_lv3():
    _house(2, tower=True)


def _tube(pts, radius, material):
    """A round tube along a polyline (used for the embossed G-face strokes)."""
    cu = bpy.data.curves.new("tube", "CURVE")
    cu.dimensions = "3D"
    sp = cu.splines.new("POLY")
    sp.points.add(len(pts) - 1)
    for pt, (x, y, z) in zip(sp.points, pts):
        pt.co = (x, y, z, 1)
    cu.bevel_depth = radius
    cu.bevel_resolution = 2
    cu.use_fill_caps = True
    o = bpy.data.objects.new("tube", cu)
    bpy.context.collection.objects.link(o)
    bpy.ops.object.select_all(action="DESELECT")
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.convert(target="MESH")
    return _finish(bpy.context.active_object, material, True, None)


def _gface(scale, z, material, back=False):
    """The GoFace smiling G (same geometry as config/brand/gf_coin.svg), in the XY plane at height z.
    back=True mirrors X and flips the eye bulge so it reads correctly from below."""
    sx = -scale if back else scale
    R = 0.21
    pts = [(math.cos(math.radians(a)) * R * sx, math.sin(math.radians(a)) * R * scale, z) for a in range(38, 354, 9)]
    a = math.radians(353)
    pts.append((math.cos(a) * R * sx, math.sin(a) * R * scale, z))
    pts.append((0.0588 * sx, -0.0256 * scale, z))
    _tube(pts, 0.026 * scale, material)
    for ex in (0.0756, 0.1596):
        sphere(0.031 * scale, (ex * sx, 0.0504 * scale, z), material, scale=(1, 1, 0.6), seg=12, rings=6)


def _rotate_built(rx):
    import mathutils
    R = mathutils.Matrix.Rotation(rx, 4, "X")
    bpy.context.view_layer.update()
    for o in _built:
        o.matrix_world = R @ o.matrix_world


PAL.update({
    "CoinRim": _lin("#fdb913"), "CoinFace": _lin("#fdc51e"), "CoinDark": _lin("#d98200"), "CoinCream": _lin("#fffbe8"),
    "BillGreen": _lin("#3fa45b"), "BillDark": _lin("#1f6e3a"), "BillLight": _lin("#c9ecc0"),
})


@asset
def gf_coin():
    """GF 幣: centred on the origin, standing up with the G-face toward -Y (front) and +Y, so it can spin
    around Z or be tossed. Diameter ~0.94."""
    cyl(0.47, 0.1, (0, 0, 0), "CoinRim", verts=48, smooth=True)
    n = 40
    for i in range(n):  # reeded edge
        a = i * 2 * math.pi / n
        b = box((0.02, 0.022, 0.1), (math.cos(a) * 0.468, math.sin(a) * 0.468, 0), "CoinDark")
        b.rotation_euler = (0, 0, a)
    for sgn in (1, -1):
        cyl(0.39, 0.012, (0, 0, sgn * 0.052), "CoinDark", verts=48, smooth=True)   # recessed ring
        cyl(0.37, 0.01, (0, 0, sgn * 0.058), "CoinFace", verts=48, smooth=True)    # face
        _gface(1.0, sgn * 0.063, "CoinCream", back=sgn < 0)
    _rotate_built(math.pi / 2)  # face normal +Z -> -Y


@asset
def gf_bill():
    """GF 鈔票 (green): lying flat, centred on the origin, 0.9 x 0.44. G-face medallion and value on top."""
    box((0.9, 0.44, 0.012), (0, 0, 0), "BillGreen", bevel=0.004)
    box((0.84, 0.38, 0.014), (0, 0, 0.001), "BillLight")
    box((0.8, 0.34, 0.016), (0, 0, 0.002), "BillGreen")
    cyl(0.15, 0.018, (0, 0, 0.003), "BillLight", verts=32, smooth=True)
    cyl(0.135, 0.02, (0, 0, 0.004), "BillDark", verts=32, smooth=True)
    _gface(0.55, 0.014, "BillLight")
    for x, y in ((-0.3, 0.1), (0.3, -0.1)):
        text_mesh("1000", 0.075, 0.004, (x, y, 0.01), "BillLight", rot=(0, 0, 0))
    text_mesh("GF", 0.1, 0.004, (-0.27, -0.09, 0.01), "BillLight", rot=(0, 0, 0))
    text_mesh("GF", 0.1, 0.004, (0.27, 0.09, 0.01), "BillLight", rot=(0, 0, 0))
    for x in (-0.395, 0.395):  # little corner bands
        box((0.012, 0.34, 0.017), (x * 0.93, 0, 0.002), "BillLight")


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


# ================================================================= Taipei city
# Each asset follows the concept art in design/reference/<name>.png (generated by Codex).

def _frustum(r_bottom, r_top, h, z0, material):
    """Square frustum aligned to the axes (a 4-sided cone rotated 45deg)."""
    o = cyl(r_bottom, h, (0, 0, z0 + h / 2), material, verts=4, r2=r_top)
    o.rotation_euler = (0, 0, math.pi / 4)
    return o


@asset
def taipei101():
    # base: slate plinth, cream pillars, teal doors
    box((1.5, 1.5, 0.12), (0, 0, 0.06), "Slate", bevel=0.03)
    box((1.15, 1.15, 0.75), (0, 0, 0.5), "Teal", bevel=0.02)
    for sx in (-1, 1):
        for k in (-0.38, 0.0, 0.38):
            box((0.1, 0.06, 0.75), (k, sx * 0.6, 0.5), "Cream", bevel=0.01)
            box((0.06, 0.1, 0.75), (sx * 0.6, k, 0.5), "Cream", bevel=0.01)
    box((1.3, 1.3, 0.08), (0, 0, 0.92), "Cream", bevel=0.02)
    # eight flared "bamboo" sections
    z = 0.96
    hb, ht, H = 0.5, 0.66, 0.82            # half-widths bottom/top of each section, section height
    tilt = math.atan((ht - hb) / H)
    for _ in range(8):
        box((hb * 2 - 0.06, hb * 2 - 0.06, 0.08), (0, 0, z + 0.04), "Slate", bevel=0.02)   # dark band
        z += 0.08
        _frustum(hb * math.sqrt(2), ht * math.sqrt(2), H, z, "Sage")
        mid = (hb + ht) / 2
        for ang in range(4):  # darker teal centre panel on each face, tilted with the flare
            a = ang * math.pi / 2
            p = box((0.42, 0.03, H * 0.98), (0, 0, 0), "Teal")
            p.location = (math.sin(a) * (mid + 0.012), -math.cos(a) * (mid + 0.012), z + H / 2)
            p.rotation_euler = (tilt, 0, a)
        for cx in (-1, 1):  # cream corner ribs
            for cy in (-1, 1):
                rib = box((0.07, 0.07, H), (0, 0, 0), "Cream")
                rib.location = (cx * (mid + 0.0), cy * (mid + 0.0), z + H / 2)
                rib.rotation_euler = (-cy * tilt, cx * tilt, 0)
        box((ht * 2 + 0.08, ht * 2 + 0.08, 0.07), (0, 0, z + H + 0.03), "Cream", bevel=0.02)  # rim
        z += H + 0.06
    # stepped crown + spire
    box((1.0, 1.0, 0.14), (0, 0, z + 0.07), "Slate", bevel=0.03); z += 0.14
    box((0.78, 0.78, 0.1), (0, 0, z + 0.05), "Cream", bevel=0.02); z += 0.1
    box((0.56, 0.56, 0.3), (0, 0, z + 0.15), "Teal", bevel=0.03); z += 0.3
    box((0.42, 0.42, 0.12), (0, 0, z + 0.06), "Cream", bevel=0.02); z += 0.12
    box((0.24, 0.24, 0.1), (0, 0, z + 0.05), "Cream", bevel=0.02); z += 0.1
    cyl(0.06, 1.1, (0, 0, z + 0.55), "Cream", verts=10, smooth=True)
    cyl(0.065, 0.08, (0, 0, z + 0.75), "Teal", verts=10, smooth=True)
    sphere(0.07, (0, 0, z + 1.1), "Cream", seg=10, rings=6)


# ---------------------------------------------------------------- city palette (sampled from design/reference)
PAL.update({k: _lin(v) for k, v in {
    "AptTile": "#f2dcb8", "AptPeach": "#f0b48c", "AptPinkWall": "#f3c9bd", "AptMintWall": "#cfe3cf",
    "Trim": "#bdb5ab", "Grille": "#f7f3ea", "WinDark": "#5f7f78", "Awning": "#7fa486", "AC": "#ece6da",
    "Pipe": "#8f969c", "Tank": "#b8bfc6", "Shed": "#7fa2c4", "ShedLight": "#9dbad6", "Plant": "#79b45a", "Pot": "#c97a4e",
    "ShopMint": "#bcd8bd", "ShopCream": "#f3e6cc", "ShopPeach": "#f2a98a", "ShopFrame": "#4f6660", "ShopGlass": "#f6e7cf",
    "SignOrange": "#f0b37a", "SignRed": "#e87c6a", "SignGreen": "#8fbf86", "ShopRoof": "#7f968d", "ShopPinkWall": "#f3c2b0",
    "SignBlue": "#86a9d9", "AwnBlue": "#86a9d9",
    "StoreCream": "#f3e9d8", "StripeGreen": "#8cc58a", "StripeOrange": "#f28c3a", "StoreRoof": "#b3adab", "StoreGlass": "#a9d3d6",
    "BoxA": "#e9a07c", "BoxB": "#9fcf8f", "BoxC": "#f3cf74",
    "TeaGreen": "#8faa7c", "TeaCream": "#f3e6cc", "TeaPeach": "#efb28d", "Tea": "#f0c995", "Pearl": "#4a3427", "Straw": "#ea8070", "Counter2": "#6a6a70",
    "OffGlassA": "#7fb1c9", "OffGlassB": "#9fcfc5", "OffFrame": "#f1e6cf", "OffBase": "#8a8a8a",
    "TempleRed": "#d9614f", "TempleRoof": "#f2a73b", "TempleCream": "#f1e1c0", "TempleTeal": "#5fa894", "Stone": "#d8d0c4",
    "LanternRed": "#e0584a", "Brass": "#c9a24a", "Incense": "#e8b04a",
    "Brick": "#c8614a", "BrickRoof": "#b9533f", "RHCream": "#f3dfb8", "RHWin": "#6b6f7a", "RHBase": "#a8a39c", "RHDoor": "#8a7e74",
    "PillarCream": "#e3dccd", "PillarBase": "#a9a39b", "TrainWhite": "#f6f2e8", "TrainBlue": "#3d6fd0", "TrainWin": "#6f8794",
    "TrainRoof": "#b8b6b4", "Bogie": "#6a6a6e", "Headlight": "#fff1c4",
    "ScooterBlue": "#97a7d8", "ScooterRed": "#e8968c", "ScootCream": "#efe3cb", "Seat": "#5b5658", "Tyre": "#4a4a4f",
    "Hill": "#8fbf86", "HillLight": "#a9d39c", "Cherry": "#f5b8cf", "CherryLight": "#fbd3e1", "Bench": "#c99a6a", "GazeboRoof": "#6fae9a",
}.items()})


def _grille(cx, y, cz, w, h, bars=5):
    """White iron window grille (鐵窗): frame + vertical bars, in front of a dark window."""
    box((w, 0.03, h), (cx, y + 0.01, cz), "WinDark")
    for zz in (cz - h / 2, cz + h / 2):
        box((w + 0.04, 0.05, 0.035), (cx, y - 0.02, zz), "Grille")
    for xx in (cx - w / 2, cx + w / 2):
        box((0.035, 0.05, h), (xx, y - 0.02, cz), "Grille")
    for k in range(1, bars):
        box((0.02, 0.04, h), (cx - w / 2 + k * w / bars, y - 0.02, cz), "Grille")
    box((w, 0.04, 0.02), (cx, y - 0.02, cz + h * 0.18), "Grille")


def _apartment(wall, floors):
    """Old Taipei walk-up (design/reference/apartment_old.png)."""
    w, d, fh = 2.4, 2.0, 0.62
    H = floors * fh
    box((w + 0.08, d + 0.08, 0.14), (0, 0, 0.07), "Trim", bevel=0.03)
    box((w, d, H), (0, 0, 0.14 + H / 2), wall, bevel=0.03)
    box((0.26, 0.02, H), (w / 2 - 0.2, -d / 2 - 0.005, 0.14 + H / 2), "AptPeach")       # tile patch
    box((0.02, 0.3, H * 0.6), (w / 2 + 0.005, 0.3, 0.14 + H * 0.4), "AptPeach")
    for k in range(floors):
        z0 = 0.14 + k * fh
        if k:
            box((w + 0.07, d + 0.07, 0.05), (0, 0, z0), "Trim")
        # front: recessed balcony with grille, peach parapet, plants
        _grille(0.0, -d / 2 - 0.005, z0 + 0.36, 1.0, 0.4, bars=6)
        box((1.15, 0.34, 0.05), (0.0, -d / 2 - 0.16, z0 + 0.04), "Trim")
        box((1.15, 0.05, 0.2), (0.0, -d / 2 - 0.32, z0 + 0.15), "AptPeach")
        for px in (-0.3, 0.25):
            cyl(0.05, 0.08, (px, -d / 2 - 0.25, z0 + 0.3), "Pot", verts=8)
            ico(0.07, (px, -d / 2 - 0.25, z0 + 0.38), "Plant", sub=1)
        # left window + sage awning
        _grille(-0.82, -d / 2 - 0.005, z0 + 0.32, 0.46, 0.34, bars=4)
        box((0.56, 0.2, 0.04), (-0.82, -d / 2 - 0.1, z0 + 0.53), "Awning", rot=(0.35, 0, 0))
        # AC unit on the right
        box((0.3, 0.16, 0.22), (0.82, -d / 2 - 0.09, z0 + 0.3), "AC", bevel=0.02)
        cyl(0.07, 0.02, (0.78, -d / 2 - 0.175, z0 + 0.3), "Pipe", verts=10, rot=(math.pi / 2, 0, 0))
        # side (+x) windows with grille + AC
        for yy in (-0.45, 0.45):
            o = len(_built)
            _grille(0, 0, 0, 0.42, 0.34, bars=4)
            for part in _built[o:]:   # rotate the grille onto the +x face
                lx, ly, lz = part.location
                part.location = (w / 2 + 0.005 - ly, yy + lx, z0 + 0.32 + lz)
                part.rotation_euler = (0, 0, math.pi / 2)
        box((0.16, 0.3, 0.22), (w / 2 + 0.09, 0.0, z0 + 0.18), "AC", bevel=0.02)
    cyl(0.035, H, (w / 2 - 0.02, -d / 2 - 0.04, 0.14 + H / 2), "Pipe", verts=8)          # drainpipe
    top = 0.14 + H
    for sx, sy, sw, sd in ((0, -d / 2, w, 0.08), (0, d / 2, w, 0.08), (-w / 2, 0, 0.08, d), (w / 2, 0, 0.08, d)):
        box((sw, sd, 0.14), (sx, sy, top + 0.07), "Trim")                                  # parapet
    # water tank on legs + blue tin rooftop shed (鐵皮加蓋)
    for lx in (-0.75, -0.45):
        for ly in (0.05, 0.35):
            box((0.04, 0.04, 0.3), (lx, ly, top + 0.15), "Pipe")
    cyl(0.26, 0.42, (-0.6, 0.2, top + 0.51), "Tank", verts=14, smooth=True)
    sphere(0.26, (-0.6, 0.2, top + 0.72), "Tank", scale=(1, 1, 0.3), seg=14, rings=6)
    box((1.05, 0.85, 0.5), (0.5, 0.3, top + 0.25), "Shed", bevel=0.015)
    box((1.2, 1.0, 0.05), (0.5, 0.3, top + 0.56), "ShedLight", rot=(0.12, 0, 0))
    _grille(0.35, -0.13, top + 0.28, 0.36, 0.22, bars=2)
    box((0.18, 0.03, 0.34), (0.78, -0.13, top + 0.17), "ShopCream")


@asset
def apt_beige():
    _apartment("AptTile", 4)


@asset
def apt_pink():
    _apartment("AptPinkWall", 5)


@asset
def apt_mint():
    _apartment("AptMintWall", 4)


def _arch(cx, y, cz, r, material, depth=0.04):
    pts = [(math.cos(a) * r, math.sin(a) * r) for a in [i * math.pi / 8 for i in range(9)]]
    prism(pts, depth, (cx, y, cz), material)


def _shophouse(wall, awn, signs):
    """Three-storey arcade shophouse with vertical signs (design/reference/shophouse_arcade.png)."""
    w, d, fh = 2.0, 1.8, 0.75
    arc = 0.45                                                  # arcade depth (騎樓)
    box((w, d - arc, fh), (0, arc / 2, fh / 2), wall)           # ground-floor shop behind the arcade
    box((w * 0.86, 0.04, fh * 0.78), (0, -d / 2 + arc - 0.02, fh * 0.42), "ShopGlass")
    for xx in (-0.45, 0, 0.45):
        box((0.04, 0.05, fh * 0.78), (xx, -d / 2 + arc - 0.04, fh * 0.42), "ShopFrame")
    for xx in (-w / 2 + 0.12, 0, w / 2 - 0.12):                 # arcade columns
        box((0.2, 0.2, fh), (xx, -d / 2 + 0.1, fh / 2), wall, bevel=0.02)
        box((0.24, 0.24, 0.14), (xx, -d / 2 + 0.1, 0.07), "ShopPeach", bevel=0.02)
        box((0.24, 0.24, 0.06), (xx, -d / 2 + 0.1, fh - 0.03), "ShopCream")
    for i in range(7):                                          # striped awning
        x = -w / 2 + 0.07 + i * (w - 0.14) / 6
        box(((w - 0.1) / 7, 0.38, 0.04), (x, -d / 2 - 0.12, fh - 0.06), awn if i % 2 == 0 else "ShopCream", rot=(0.4, 0, 0))
    upper = fh * 2
    box((w, d, upper), (0, 0, fh + upper / 2), wall, bevel=0.02)
    box((w + 0.06, d + 0.06, 0.07), (0, 0, fh + 0.03), "ShopCream")
    box((w + 0.06, d + 0.06, 0.07), (0, 0, fh * 2 + 0.03), "ShopCream")
    for k in range(2):
        z = fh * (k + 1) + 0.38
        for xx in (-0.45, 0.45):
            box((0.5, 0.03, 0.46), (xx, -d / 2 - 0.005, z), "ShopFrame")
            box((0.42, 0.04, 0.38), (xx, -d / 2 - 0.012, z), "ShopGlass")
            box((0.02, 0.05, 0.38), (xx, -d / 2 - 0.02, z), "ShopFrame")
            box((0.42, 0.05, 0.02), (xx, -d / 2 - 0.02, z + 0.08), "ShopFrame")
            _arch(xx, -d / 2 - 0.01, z + 0.23, 0.25, "ShopPeach")
            box((0.52, 0.08, 0.05), (xx, -d / 2 - 0.04, z - 0.25), "ShopCream")
        if k == 0:                                              # balcony balustrade
            box((1.6, 0.25, 0.05), (0, -d / 2 - 0.12, fh + 0.1), "ShopCream")
            box((1.6, 0.05, 0.05), (0, -d / 2 - 0.23, fh + 0.32), "ShopCream")
            for i in range(9):
                box((0.04, 0.04, 0.2), (-0.72 + i * 0.18, -d / 2 - 0.23, fh + 0.22), "ShopCream")
    top = fh * 3
    box((w + 0.1, d + 0.1, 0.1), (0, 0, top + 0.05), "ShopCream", bevel=0.02)       # cornice
    box((w * 0.7, 0.12, 0.3), (0, -d / 2 + 0.02, top + 0.25), "ShopCream", bevel=0.02)
    _arch(0, -d / 2 - 0.02, top + 0.38, 0.32, "ShopPeach", depth=0.06)              # pediment
    cyl(0.09, 0.03, (0, -d / 2 - 0.06, top + 0.5), "ShopCream", verts=14, rot=(math.pi / 2, 0, 0))
    box((w * 0.98, d * 0.9, 0.08), (0, 0.08, top + 0.14), "ShopRoof", rot=(-0.12, 0, 0))
    # vertical signboards sticking out over the street (直立招牌)
    for (x, z, col) in signs:
        box((0.09, 0.36, 0.62), (x, -d / 2 - 0.18, z), col, bevel=0.03)
        box((0.11, 0.3, 0.54), (x, -d / 2 - 0.18, z), "ShopCream", bevel=0.02)
        box((0.07, 0.38, 0.56), (x, -d / 2 - 0.18, z), col)
        for dz in (-0.2, 0.2):
            box((0.03, 0.18, 0.03), (x, -d / 2 - 0.03, z + dz), "ShopFrame")


@asset
def shophouse_a():
    _shophouse("ShopMint", "SignGreen", [(-w2, 1.85, "SignOrange") for w2 in (0.92,)] + [(-0.92, 1.12, "SignRed"), (0.92, 1.5, "SignGreen")])


@asset
def shophouse_b():
    _shophouse("ShopPinkWall", "AwnBlue", [(-0.92, 1.6, "SignBlue"), (0.92, 1.85, "SignOrange"), (0.92, 1.12, "SignGreen")])


@asset
def conv_store():
    """Generic corner convenience store with green/orange stripes (design/reference/conv_store.png)."""
    w, d, h = 2.1, 1.9, 0.95
    box((w + 0.06, d + 0.06, 0.12), (0, 0, 0.06), "Trim", bevel=0.02)
    box((w, d, h), (0, 0, 0.12 + h / 2), "StoreCream", bevel=0.05)
    for x in (-0.68, 0.68):                                     # display windows with shelves behind
        box((0.62, 0.04, 0.5), (x, -d / 2 - 0.005, 0.5), "StoreGlass")
        for row, col in ((0.38, "BoxA"), (0.56, "BoxB")):
            box((0.5, 0.06, 0.03), (x, -d / 2 + 0.06, row - 0.04), "StoreCream")
            for k in range(3):
                box((0.1, 0.06, 0.09), (x - 0.15 + k * 0.15, -d / 2 + 0.06, row + 0.02), (col, "BoxC", "BoxB")[k])
    box((0.56, 0.04, 0.62), (0, -d / 2 - 0.005, 0.44), "StoreGlass")    # sliding doors
    box((0.03, 0.05, 0.62), (0, -d / 2 - 0.02, 0.44), "StoreCream")
    box((0.03, 0.62, 0.5), (w / 2 + 0.005, -0.2, 0.5), "StoreGlass")    # side window
    for z, col in ((0.98, "StripeGreen"), (0.9, "StripeOrange")):        # brand-free stripes
        box((w + 0.02, d + 0.02, 0.05), (0, 0, z), col)
    box((w - 0.2, d - 0.2, 0.04), (0, 0, 0.12 + h + 0.01), "StoreRoof")
    for (sx, sy, sw, sd) in ((0, -d / 2 + 0.05, w, 0.1), (0, d / 2 - 0.05, w, 0.1), (-w / 2 + 0.05, 0, 0.1, d), (w / 2 - 0.05, 0, 0.1, d)):
        box((sw, sd, 0.08), (sx, sy, 0.12 + h + 0.04), "StoreCream", bevel=0.02)
    box((0.4, 0.3, 0.26), (0.55, 0.3, 0.12 + h + 0.15), "AC", bevel=0.03)
    box((0.36, 0.3, 0.08), (-0.5, 0.1, 0.12 + h + 0.06), "StoreCream", bevel=0.02)


@asset
def tea_shop():
    """Bubble-tea kiosk with a giant cup on the roof (design/reference/tea_shop.png)."""
    w, d, h = 1.3, 1.1, 1.0
    box((w + 0.1, d + 0.1, 0.1), (0, 0, 0.05), "TeaGreen", bevel=0.03)
    box((w, d, h), (0, 0, 0.1 + h / 2), "TeaPeach", bevel=0.03)
    for x in (-w / 2 + 0.06, w / 2 - 0.06):
        box((0.12, 0.04, h), (x, -d / 2 - 0.01, 0.1 + h / 2), "TeaCream")
    box((0.7, 0.05, 0.4), (-0.12, -d / 2 + 0.02, 0.72), "Counter2")      # serving window
    box((0.62, 0.04, 0.34), (-0.12, -d / 2 + 0.0, 0.74), "TeaCream")
    box((0.78, 0.22, 0.05), (-0.12, -d / 2 - 0.08, 0.52), "Counter2")
    box((0.1, 0.06, 0.08), (-0.3, -d / 2 - 0.08, 0.58), "TeaCream")
    box((0.08, 0.06, 0.12), (0.0, -d / 2 - 0.08, 0.6), "TeaCream")
    box((0.22, 0.04, 0.3), (0.42, -d / 2 - 0.01, 0.62), "TeaCream")      # menu board
    for i in range(5):                                                     # striped awning
        box((w / 5, 0.3, 0.04), (-w / 2 + w / 10 + i * w / 5, -d / 2 - 0.12, 0.98), "TeaGreen" if i % 2 == 0 else "TeaCream", rot=(0.4, 0, 0))
    box((w, 0.08, 0.2), (0, -d / 2 - 0.02, 1.0 + 0.04), "TeaPeach")       # sign band
    box((w * 0.9, 0.09, 0.14), (0, -d / 2 - 0.02, 1.04), "TeaCream")
    box((w + 0.08, d + 0.08, 0.08), (0, 0, 0.1 + h + 0.04), "TeaGreen", bevel=0.03)
    z = 0.1 + h + 0.08
    cyl(0.36, 0.08, (0, 0.02, z + 0.04), "TeaCream", verts=20, smooth=True)          # cup holder
    cyl(0.28, 0.66, (0, 0.02, z + 0.08 + 0.33), "Tea", verts=16, r2=0.38, smooth=True)
    for i in range(9):
        a = -math.pi * 0.85 + i * (math.pi * 0.7 / 8)
        sphere(0.06, (math.cos(a) * 0.29, 0.02 + math.sin(a) * 0.29, z + 0.17 + (i % 2) * 0.07), "Pearl", seg=8, rings=5)
    sphere(0.4, (0, 0.02, z + 0.74), "Glass", scale=(1, 1, 0.45))                     # dome lid
    cyl(0.41, 0.06, (0, 0.02, z + 0.75), "Glass", verts=20, smooth=True)
    cyl(0.05, 0.7, (0.06, 0.02, z + 1.0), "Straw", verts=10, rot=(0, 0.15, 0), smooth=True)


@asset
def office_tower():
    """Glass office tower with cream frame (design/reference/office_tower.png)."""
    w, floors, fh = 2.0, 8, 0.6
    box((w + 0.12, w + 0.12, 0.12), (0, 0, 0.06), "OffBase", bevel=0.03)
    box((w - 0.04, w - 0.04, 0.72), (0, 0, 0.48), "OffGlassB")
    box((0.5, 0.04, 0.5), (0, -w / 2 - 0.0, 0.37), "OffFrame")
    box((0.4, 0.05, 0.44), (0, -w / 2 - 0.01, 0.34), "OffGlassB")
    z0 = 0.84
    for k in range(floors):
        z = z0 + k * fh
        box((w - 0.06, w - 0.06, fh), (0, 0, z + fh / 2), "OffGlassA" if k % 2 == 0 else "OffGlassB")
        box((w + 0.04, w + 0.04, 0.07), (0, 0, z), "OffFrame")
    box((w + 0.04, w + 0.04, 0.1), (0, 0, z0 + floors * fh), "OffFrame", bevel=0.02)
    for sx in (-1, 1):                                       # corner piers + mullions
        for sy in (-1, 1):
            box((0.1, 0.1, floors * fh + 0.8), (sx * w / 2, sy * w / 2, 0.12 + (floors * fh + 0.8) / 2), "OffFrame")
    for k in range(1, 5):
        x = -w / 2 + k * w / 5
        box((0.04, 0.04, floors * fh), (x, -w / 2 - 0.01, z0 + floors * fh / 2), "OffFrame")
        box((0.04, 0.04, floors * fh), (w / 2 + 0.01, x, z0 + floors * fh / 2), "OffFrame")
    top = z0 + floors * fh + 0.05
    box((w - 0.2, w - 0.2, 0.06), (0, 0, top + 0.03), "OffBase")
    box((0.8, 0.6, 0.4), (0.1, 0.2, top + 0.26), "OffFrame", bevel=0.04)
    box((0.3, 0.3, 0.2), (0.65, 0.4, top + 0.16), "Trim", bevel=0.02)


@asset
def temple():
    """Taiwanese temple: red hall, orange tiled roof, swallowtail ridge (design/reference/temple.png)."""
    box((3.2, 2.5, 0.25), (0, 0, 0.125), "Stone", bevel=0.04)
    for i, (w, z) in enumerate(((1.3, 0.06), (1.1, 0.14))):                       # front steps
        box((w, 0.25, 0.12), (0, -1.25 - 0.12 * (2 - i), z), "Stone", bevel=0.02)
    for x in (-1.35, 1.35):                                                         # railings
        box((0.5, 0.12, 0.3), (x, -1.05, 0.4), "TempleCream", bevel=0.02)
        box((0.3, 0.13, 0.12), (x, -1.06, 0.4), "TempleTeal")
        for xx in (x - 0.25, x + 0.25):
            box((0.12, 0.14, 0.42), (xx, -1.05, 0.46), "TempleCream", bevel=0.02)
            sphere(0.08, (xx, -1.05, 0.72), "TempleCream", seg=10, rings=6)
    box((2.4, 1.6, 1.1), (0, 0.15, 0.25 + 0.55), "TempleRed", bevel=0.03)
    for x in (-1.0, -0.45, 0.45, 1.0):                                              # columns
        cyl(0.1, 1.1, (x, -0.72, 0.8), "TempleRed", verts=12, smooth=True)
        cyl(0.13, 0.1, (x, -0.72, 0.3), "TempleCream", verts=12, smooth=True)
    box((0.62, 0.05, 0.85), (0, -0.66, 0.68), "TempleCream", bevel=0.02)           # doorway
    box((0.5, 0.06, 0.78), (0, -0.67, 0.64), "Pearl")
    for x in (-0.75, 0.75):                                                         # windows
        box((0.32, 0.05, 0.32), (x, -0.66, 0.8), "TempleCream", bevel=0.01)
        for k in (-0.07, 0, 0.07):
            box((0.025, 0.06, 0.24), (x + k, -0.67, 0.8), "TempleRed")
    for x in (-0.5, 0.5):                                                           # lanterns
        cyl(0.01, 0.12, (x, -0.86, 1.22), "Brass", verts=6)
        sphere(0.13, (x, -0.86, 1.05), "LanternRed", scale=(1, 1, 0.85))
        cyl(0.07, 0.04, (x, -0.86, 1.17), "Brass", verts=10)
        cyl(0.07, 0.04, (x, -0.86, 0.93), "Brass", verts=10)
        cyl(0.015, 0.12, (x, -0.86, 0.85), "Incense", verts=6)
    sphere(0.17, (0, -1.0, 0.42), "Brass", scale=(1, 1, 0.75))                    # censer
    for x in (-0.13, 0.13):
        torus(0.05, 0.015, (x * 1.3, -1.0, 0.48), "Brass", rot=(math.pi / 2, 0, math.pi / 2))
    for x in (-0.05, 0, 0.05):
        cyl(0.012, 0.22, (x, -1.0, 0.6), "Incense", verts=5)
    # roof: big orange prism with tile rolls, red/cream eaves, swallowtail ridge
    z = 1.35
    prism([(-1.65, 0), (1.65, 0), (0, 0.75)], 2.3, (0, 0.15, z), "TempleRoof")
    box((3.4, 2.4, 0.08), (0, 0.15, z + 0.02), "TempleRed", bevel=0.02)
    slope = math.atan(0.75 / 1.65)
    for i in range(12):                                                             # tile rolls (front slope)
        x = -1.4 + i * (2.8 / 11)
        o = cyl(0.06, 1.2, (x, -0.42, z + 0.37), "TempleRoof", verts=8, rot=(math.pi / 2 - (math.pi / 2 - slope) * 0 - slope * 0, 0, 0), smooth=True)
        o.rotation_euler = (math.pi / 2 + 0.0, 0, 0)
        o.scale = (1, 1, 1)
        o.location = (x, -0.48, z + 0.36)
        o.rotation_euler = (math.radians(90) - math.atan(0.75 / 1.15), 0, 0)
    box((3.0, 0.2, 0.18), (0, 0.15, z + 0.8), "TempleCream", bevel=0.03)          # ridge
    box((2.6, 0.12, 0.08), (0, 0.04, z + 0.8), "TempleTeal")
    for sx in (-1, 1):                                                              # swallowtails sweep up and out
        c = cone(0.12, 0.9, (sx * 1.65, 0.15, z + 1.0), "TempleCream", verts=8)
        c.rotation_euler = (0, -sx * 0.9, 0)
        c2 = cone(0.08, 0.7, (sx * 1.72, 0.15, z + 1.05), "TempleRed", verts=8)
        c2.rotation_euler = (0, -sx * 0.9, 0)
    cone(0.12, 0.3, (0, 0.15, z + 1.05), "LanternRed", verts=8)                     # flame pearl
    sphere(0.08, (0, 0.13, z + 1.0), "TempleCream", seg=10, rings=6)
    for sx in (-1, 1):                                                              # two little dragons
        for k in range(5):
            sphere(0.08 - k * 0.008, (sx * (0.35 + k * 0.15), 0.15, z + 0.95 + math.sin(k * 1.4) * 0.08), "TempleTeal", seg=10, rings=6)
        sphere(0.1, (sx * 0.28, 0.12, z + 1.02), "TempleTeal", seg=10, rings=6)
        cone(0.03, 0.12, (sx * 0.3, 0.12, z + 1.12), "TempleCream", verts=6)


@asset
def red_house():
    """Ximen Red House: octagonal brick hall (design/reference/red_house.png)."""
    R = 1.25
    rot8 = (0, 0, math.pi / 8)
    cyl(R + 0.06, 0.22, (0, 0, 0.11), "RHBase", verts=8, rot=rot8)
    cyl(R, 1.7, (0, 0, 0.22 + 0.85), "Brick", verts=8, rot=rot8)
    cyl(R + 0.05, 0.08, (0, 0, 1.0), "RHCream", verts=8, rot=rot8)
    cyl(R + 0.08, 0.14, (0, 0, 1.95), "RHCream", verts=8, rot=rot8)
    cyl(R + 0.08, 0.85, (0, 0, 2.02 + 0.42), "BrickRoof", verts=8, rot=rot8, r2=0.3)
    cyl(0.34, 0.14, (0, 0, 2.9), "RHCream", verts=8, rot=rot8)
    apo = R * math.cos(math.pi / 8)
    for k in range(8):
        a = k * math.pi / 4
        cx, cy = math.sin(a), -math.cos(a)                 # k=0 faces -Y (front)
        # corner quoins + top corner blocks
        ca = a + math.pi / 8
        qx, qy = math.sin(ca) * R, -math.cos(ca) * R
        for z in (0.45, 0.75, 1.25, 1.6):
            box((0.16, 0.16, 0.1), (qx, qy, z), "RHCream", rot=(0, 0, ca))
        box((0.22, 0.22, 0.2), (qx * 1.04, qy * 1.04, 2.05), "RHCream", bevel=0.03, rot=(0, 0, ca))
        # windows: arched upper, smaller lower (front face gets the door)
        for (z, h, wdt) in ((1.45, 0.42, 0.36), (0.6, 0.32, 0.26)):
            if k == 0 and z < 1:
                continue
            o = len(_built)
            box((wdt + 0.08, 0.04, h + 0.08), (0, 0, 0), "RHCream")
            box((wdt, 0.05, h), (0, -0.01, 0), "RHWin")
            box((0.03, 0.06, h), (0, -0.02, 0), "RHCream")
            _arch(0, -0.01, h / 2 + 0.02, wdt / 2 + 0.04, "RHCream", depth=0.05)
            for part in _built[o:]:
                lx, ly, lz = part.location
                part.location = (cx * (apo + 0.01) + lx * math.cos(a) - ly * math.sin(a), cy * (apo + 0.01) + lx * math.sin(a) + ly * math.cos(a), z + lz)
                part.rotation_euler = (part.rotation_euler[0], part.rotation_euler[1], a)
    # front door with grey canopy
    box((0.5, 0.06, 0.62), (0, -apo - 0.02, 0.53), "RHCream")
    box((0.4, 0.07, 0.54), (0, -apo - 0.03, 0.5), "RHDoor")
    torus(0.3, 0.06, (0, -apo - 0.08, 0.85), "RHBase", rot=(math.pi / 2, 0, 0), arc_half=True)
    box((0.7, 0.3, 0.1), (0, -apo - 0.15, 0.27), "RHCream", bevel=0.02)


@asset
def mrt_pillar():
    """One elevated-guideway pier; the beam itself is drawn in three.js (design/reference/mrt_elevated.png)."""
    box((0.9, 0.9, 0.22), (0, 0, 0.11), "PillarBase", bevel=0.04)
    box((0.55, 0.55, 1.6), (0, 0, 0.22 + 0.8), "PillarCream", bevel=0.05)
    cyl(0.5, 0.35, (0, 0, 1.82 + 0.17), "PillarCream", verts=4, rot=(0, 0, math.pi / 4), r2=0.78)


@asset
def mrt_train():
    """Two-car white train with a blue stripe; long axis on Y, nose at -Y."""
    for i, y in enumerate((-1.2, 1.2)):
        box((0.95, 2.3, 0.82), (0, y, 0.5), "TrainWhite", bevel=0.16)
        box((0.97, 2.2, 0.1), (0, y, 0.32), "TrainBlue")
        box((0.6, 1.6, 0.1), (0, y, 0.96), "TrainRoof", bevel=0.04)
        for k in range(4):                                         # side windows
            yy = y - 0.8 + k * 0.53
            for sx in (-1, 1):
                box((0.02, 0.26, 0.22), (sx * 0.48, yy, 0.62), "TrainWin")
        for sx in (-1, 1):
            box((0.02, 0.3, 0.5), (sx * 0.48, y + 0.25, 0.5), "TrainWhite")
            box((0.025, 0.02, 0.5), (sx * 0.485, y + 0.25, 0.5), "Trim")
        for yy in (y - 0.7, y + 0.7):                              # bogies
            box((0.7, 0.5, 0.16), (0, yy, 0.08), "Bogie", bevel=0.04)
    box((0.85, 0.2, 0.6), (0, 0, 0.5), "Bogie")                    # gangway
    box((0.72, 0.1, 0.32), (0, -2.33, 0.62), "TrainWin", bevel=0.03)   # windscreen
    for sx in (-0.3, 0.3):
        box((0.12, 0.04, 0.06), (sx, -2.36, 0.36), "Headlight")


def _scooter(paint):
    """Little scooter, long axis on Y, front at -Y (design/reference/scooter.png)."""
    for y in (-0.42, 0.4):
        cyl(0.17, 0.11, (0, y, 0.17), "Tyre", verts=14, rot=(0, math.pi / 2, 0), smooth=True)
        cyl(0.09, 0.12, (0, y, 0.17), "ScootCream", verts=10, rot=(0, math.pi / 2, 0), smooth=True)
    box((0.26, 0.42, 0.06), (0, -0.02, 0.24), "Seat", bevel=0.02)                 # floorboard
    box((0.32, 0.16, 0.5), (0, -0.33, 0.45), paint, bevel=0.06, rot=(0.3, 0, 0))   # leg shield
    box((0.08, 0.17, 0.5), (0, -0.35, 0.45), "ScootCream", rot=(0.3, 0, 0))
    sphere(0.17, (0, -0.42, 0.26), paint, scale=(1, 1.1, 0.6))                    # front fender
    box((0.34, 0.5, 0.3), (0, 0.32, 0.38), paint, bevel=0.1)                        # rear body
    box((0.3, 0.46, 0.09), (0, 0.27, 0.58), "Seat", bevel=0.04)
    box((0.06, 0.2, 0.2), (0, 0.6, 0.6), "ScootCream", bevel=0.02)                 # rear rack
    box((0.16, 0.12, 0.12), (0, -0.44, 0.76), paint, bevel=0.04)                    # headset
    cyl(0.07, 0.03, (0, -0.51, 0.76), "Headlight", verts=12, rot=(math.pi / 2, 0, 0))
    cyl(0.02, 0.5, (0, -0.42, 0.8), "Seat", verts=8, rot=(0, math.pi / 2, 0))      # handlebar
    for sx in (-1, 1):
        cyl(0.012, 0.16, (sx * 0.17, -0.42, 0.9), "ScootCream", verts=6)
        cyl(0.05, 0.02, (sx * 0.17, -0.42, 0.99), "ScootCream", verts=10, rot=(math.pi / 2, 0, 0))
    box((0.1, 0.03, 0.05), (0, 0.6, 0.45), "SignRed")


PAL.update({
    "HelmetA": _lin("#f2c14e"), "HelmetB": _lin("#f4f1ea"), "ShirtA": _lin("#6fae9a"), "ShirtB": _lin("#e9a07c"),
    "Jeans": _lin("#56709e"), "Visor": _lin("#3c4a5c"),
    "TaxiYellow": _lin("#f7c948"), "CarWhite": _lin("#f4f1ea"), "CarBlue": _lin("#6d93d6"), "CarGlass": _lin("#7fa3b6"),
    "CarDark": _lin("#4a4a52"), "TailLight": _lin("#e0584a"),
})


def _limb(p0, p1, r, material):
    """A capsule-ish cylinder from p0 to p1 (with ball joints at both ends)."""
    import mathutils
    a, b = mathutils.Vector(p0), mathutils.Vector(p1)
    d = b - a
    o = cyl(r, d.length, tuple((a + b) / 2), material, verts=8, smooth=True)
    o.rotation_mode = "QUATERNION"
    o.rotation_quaternion = d.normalized().to_track_quat("Z", "Y")
    for p in (a, b):
        sphere(r, tuple(p), material, seg=8, rings=5)


def _rider(helmet, shirt):
    """Little rider sitting on the scooter seat, hands on the grips (scooter frame: front at -Y)."""
    box((0.24, 0.2, 0.12), (0, 0.22, 0.7), "Jeans", bevel=0.04)                     # hips on the seat
    box((0.26, 0.17, 0.3), (0, 0.13, 0.88), shirt, bevel=0.06, rot=(0.3, 0, 0))     # torso, leaning in
    sphere(0.115, (0, 0.04, 1.12), "Skin")                                          # head
    sphere(0.13, (0, 0.07, 1.16), helmet, scale=(1, 1, 0.82))                        # helmet
    box((0.2, 0.05, 0.025), (0, -0.07, 1.245), "Visor", bevel=0.008)                # visor brim
    for sx in (-0.04, 0.04):
        sphere(0.016, (sx, -0.07, 1.1), "Eye", seg=6, rings=4)
    for sx in (-1, 1):
        _limb((sx * 0.14, 0.08, 0.98), (sx * 0.17, -0.4, 0.92), 0.035, shirt)        # arms to the grips
        sphere(0.035, (sx * 0.17, -0.42, 0.92), "Skin", seg=8, rings=5)            # hands
        _limb((sx * 0.09, 0.2, 0.68), (sx * 0.11, -0.06, 0.62), 0.045, "Jeans")      # thighs
        _limb((sx * 0.11, -0.06, 0.62), (sx * 0.1, -0.12, 0.33), 0.04, "Jeans")      # shins
        box((0.08, 0.14, 0.06), (sx * 0.1, -0.15, 0.3), "Shoe", bevel=0.02)


@asset
def scooter_blue():
    _scooter("ScooterBlue")
    _rider("HelmetA", "ShirtA")


@asset
def scooter_red():
    _scooter("ScooterRed")
    _rider("HelmetB", "ShirtB")


def _car(paint, taxi=False):
    """Chunky little city car; long axis on Y, front at -Y."""
    box((0.66, 1.3, 0.34), (0, 0, 0.32), paint, bevel=0.13)                         # body
    box((0.56, 0.72, 0.3), (0, 0.1, 0.6), paint, bevel=0.1)                          # cabin
    box((0.5, 0.04, 0.22), (0, -0.27, 0.6), "CarGlass", bevel=0.02, rot=(-0.45, 0, 0))   # windscreen
    box((0.48, 0.04, 0.2), (0, 0.46, 0.6), "CarGlass", bevel=0.02, rot=(0.4, 0, 0))      # rear window
    for sx in (-1, 1):
        for y in (-0.06, 0.26):
            box((0.03, 0.26, 0.18), (sx * 0.285, y, 0.62), "CarGlass", bevel=0.01)  # side windows
        for y in (-0.42, 0.42):
            cyl(0.15, 0.12, (sx * 0.31, y, 0.15), "Tyre", verts=14, rot=(0, math.pi / 2, 0), smooth=True)
            cyl(0.07, 0.13, (sx * 0.31, y, 0.15), "ScootCream", verts=10, rot=(0, math.pi / 2, 0), smooth=True)
        box((0.12, 0.04, 0.07), (sx * 0.22, -0.66, 0.36), "Headlight", bevel=0.015)
        box((0.1, 0.04, 0.06), (sx * 0.23, 0.66, 0.38), "TailLight", bevel=0.015)
        box((0.02, 0.08, 0.04), (sx * 0.34, -0.12, 0.42), "CarDark")               # door handle
    for y in (-0.67, 0.67):
        box((0.62, 0.06, 0.08), (0, y, 0.2), "CarDark", bevel=0.02)                 # bumpers
    box((0.3, 0.03, 0.08), (0, -0.665, 0.28), "CarDark")                            # grille
    if taxi:
        box((0.28, 0.12, 0.1), (0, 0.1, 0.8), "CarWhite", bevel=0.03)               # roof sign
        text_mesh("TAXI", 0.07, 0.004, (0, 0.035, 0.8), "CarDark")
        for sx in (-1, 1):
            box((0.02, 0.62, 0.05), (sx * 0.335, 0.0, 0.42), "CarDark")             # checker stripe


@asset
def car_taxi():
    _car("TaxiYellow", taxi=True)


@asset
def car_white():
    _car("CarWhite")


@asset
def car_blue():
    _car("CarBlue")


@asset
def mountain():
    """Soft green hills for the horizon (design/reference/yangmingshan.png)."""
    ico(1.0, (0, 0, 0), "Hill", sub=3, scale=(1.6, 1.0, 0.75), jitter=0.04)
    ico(0.7, (1.3, 0.2, 0), "HillLight", sub=3, scale=(1.3, 0.9, 0.6), jitter=0.05)
    ico(0.6, (-1.4, 0.1, 0), "HillLight", sub=3, scale=(1.2, 0.9, 0.5), jitter=0.05)


@asset
def tree_cherry():
    cyl(0.08, 0.55, (0, 0, 0.27), "Trunk", verts=8, r2=0.06)
    ico(0.4, (0, 0, 0.8), "Cherry", sub=2, scale=(1, 1, 0.85), jitter=0.05)
    ico(0.28, (0.24, 0.05, 0.72), "CherryLight", sub=2, jitter=0.05)
    ico(0.26, (-0.22, -0.06, 0.74), "Cherry", sub=2, jitter=0.05)
    ico(0.22, (0, 0, 1.08), "CherryLight", sub=2, jitter=0.05)


@asset
def bench():
    for y in (-0.05, 0.05):
        box((0.9, 0.08, 0.04), (0, y, 0.28), "Bench", bevel=0.01)
    for z in (0.4, 0.5):
        box((0.9, 0.04, 0.07), (0, 0.13, z), "Bench", bevel=0.01)
    for x in (-0.38, 0.38):
        box((0.05, 0.28, 0.28), (x, 0.02, 0.14), "Lamp")
        box((0.05, 0.04, 0.32), (x, 0.13, 0.4), "Lamp")


@asset
def gazebo():
    cyl(1.0, 0.15, (0, 0, 0.075), "Stone", verts=6, smooth=False)
    for k in range(6):
        a = k * math.pi / 3
        cyl(0.06, 1.0, (math.cos(a) * 0.82, math.sin(a) * 0.82, 0.65), "TempleCream", verts=8, smooth=True)
    cyl(1.15, 0.1, (0, 0, 1.18), "TempleCream", verts=6)
    cyl(1.2, 0.55, (0, 0, 1.5), "GazeboRoof", verts=6, r2=0.12)
    sphere(0.1, (0, 0, 1.82), "TempleCream", seg=10, rings=6)


# ---------------------------------------------------------------- island diorama extras
PAL.update({k: _lin(v) for k, v in {
    "Sail": "#fbf6ec", "SailStripe": "#e8775f", "HullRed": "#e8775f", "Deck": "#d8b48a", "Mast": "#8a6a4a",
    "Terrace1": "#9cc68a", "Terrace2": "#b5d69c", "Terrace3": "#cfe5b0", "Sand": "#efd9aa", "Parasol1": "#f0a35e", "Parasol2": "#f6d77a",
    "Towel": "#7fb6d6", "TurbineWhite": "#f5f5f2", "Crane": "#f2b33d", "CraneDark": "#5b5f66", "Scaffold": "#c9c3b8",
    "BusOrange": "#f08a4b", "BusCream": "#f6ead4", "IslandRock": "#bfb5a6",
}.items()})


@asset
def sailboat():
    box((0.9, 0.34, 0.16), (0, 0, 0.1), "HullRed", bevel=0.07)
    box((0.8, 0.28, 0.04), (0, 0, 0.2), "Deck")
    cyl(0.02, 1.1, (0.05, 0, 0.75), "Mast", verts=6)
    prism([(0.08, 0.25), (0.55, 0.25), (0.08, 1.25)], 0.02, (0, 0, 0), "Sail")
    prism([(0.02, 0.35), (-0.4, 0.35), (0.02, 1.05)], 0.02, (0, 0, 0), "Sail")
    prism([(0.08, 0.25), (0.55, 0.25), (0.46, 0.42), (0.08, 0.42)], 0.025, (0, 0, 0), "SailStripe")


@asset
def islet_terraced():
    """Stepped green islet (rice-terrace feel)."""
    cyl(1.6, 0.4, (0, 0, -0.05), "Sand", verts=24, smooth=True)
    for i, (r, col) in enumerate(((1.4, "Terrace1"), (1.1, "Terrace2"), (0.8, "Terrace1"), (0.5, "Terrace3"))):
        cyl(r, 0.22, (0, 0, 0.15 + i * 0.2), col, verts=24, smooth=True)
    cyl(0.06, 0.4, (0.15, 0.1, 1.0), "Trunk", verts=6)
    ico(0.22, (0.15, 0.1, 1.25), "Leaf", sub=2, jitter=0.05)


@asset
def islet_sand():
    """Little sandbar with parasols and towels."""
    ico(1.0, (0, 0, -0.35), "Sand", sub=3, scale=(1.7, 1.2, 0.45), jitter=0.02)
    for (x, y, col) in ((-0.5, 0.1, "Parasol1"), (0.45, -0.15, "Parasol2")):
        cyl(0.02, 0.6, (x, y, 0.3), "Mast", verts=6)
        cone(0.35, 0.18, (x, y, 0.62), col, verts=12)
        box((0.25, 0.42, 0.02), (x + 0.25, y - 0.1, 0.1), "Towel")
    for (x, y) in ((0.9, 0.3), (-1.0, -0.3)):
        ico(0.12, (x, y, 0.05), "IslandRock", sub=1, jitter=0.15, smooth=False)


@asset
def wind_turbine():
    """Tower + nacelle; the rotor is a separate asset so it can spin."""
    cyl(0.12, 3.2, (0, 0, 1.6), "TurbineWhite", verts=12, r2=0.07, smooth=True)
    box((0.22, 0.42, 0.2), (0, 0.05, 3.25), "TurbineWhite", bevel=0.06)


@asset
def turbine_rotor():
    """Three blades around the local origin, facing -Y (spin around Y in three: local Z)."""
    sphere(0.1, (0, 0, 0), "TurbineWhite", scale=(1, 1.4, 1))
    for k in range(3):
        a = k * 2 * math.pi / 3
        b = box((0.12, 0.03, 1.4), (0, 0, 0), "TurbineWhite", bevel=0.02)
        b.location = (math.sin(a) * 0.72, -0.02, math.cos(a) * 0.72)
        b.rotation_euler = (0, a, 0)


@asset
def crane():
    """Construction tower crane + a half-built frame (Taipei is always building something)."""
    box((2.0, 1.8, 0.12), (0, 0, 0.06), "Scaffold", bevel=0.02)
    for z in (0.6, 1.2, 1.8):                                   # unfinished concrete floors
        box((1.7, 1.5, 0.08), (0.1, 0.1, z), "Scaffold")
    for sx in (-0.7, 0.9):
        for sy in (-0.6, 0.8):
            box((0.1, 0.1, 1.85), (sx, sy, 0.95), "Scaffold")
    box((0.18, 0.18, 4.2), (-0.75, -0.65, 2.1), "Crane")       # mast
    for z in [0.4 + k * 0.5 for k in range(8)]:
        box((0.2, 0.02, 0.02), (-0.75, -0.75, z), "CraneDark", rot=(0, 0.6, 0))
    box((3.4, 0.16, 0.16), (0.5, -0.65, 4.25), "Crane")         # jib
    box((0.9, 0.16, 0.16), (-1.6, -0.65, 4.25), "Crane")        # counter jib
    box((0.4, 0.3, 0.3), (-1.8, -0.65, 4.05), "CraneDark", bevel=0.03)
    box((0.3, 0.3, 0.3), (-0.75, -0.65, 4.5), "CraneDark", bevel=0.03)   # cab
    cyl(0.01, 1.6, (1.6, -0.65, 3.4), "CraneDark", verts=4)
    box((0.3, 0.3, 0.2), (1.6, -0.65, 2.55), "Brick", bevel=0.02)


@asset
def bus():
    """Rounded city bus; long axis on Y, front at -Y."""
    box((0.9, 2.4, 0.9), (0, 0, 0.6), "BusOrange", bevel=0.18)
    box((0.92, 2.3, 0.34), (0, 0, 0.82), "BusCream", bevel=0.05)
    for k in range(5):
        y = -0.85 + k * 0.42
        for sx in (-1, 1):
            box((0.02, 0.32, 0.24), (sx * 0.47, y, 0.82), "TrainWin")
    box((0.7, 0.04, 0.34), (0, -1.21, 0.82), "TrainWin", bevel=0.02)
    for sx in (-0.3, 0.3):
        box((0.12, 0.04, 0.06), (sx, -1.22, 0.4), "Headlight")
    for y in (-0.8, 0.8):
        for sx in (-1, 1):
            cyl(0.16, 0.1, (sx * 0.43, y, 0.17), "Tyre", verts=12, rot=(0, math.pi / 2, 0), smooth=True)


# ---------------------------------------------------------------- build + export
def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    _mats.clear()


def merge_built(name):
    """Bake modifiers and join all parts: three.js then gets one mesh per material, not per part."""
    bpy.ops.object.select_all(action="DESELECT")
    for o in _built:
        o.select_set(True)
    bpy.context.view_layer.objects.active = _built[0]
    bpy.ops.object.convert(target="MESH")
    if len(_built) > 1:
        bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    o.name = name
    _built[:] = [o]


def export(name):
    merge_built(name)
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
    import mathutils
    def width(objs):
        xs = [(o.matrix_world @ mathutils.Vector(c)).x for o in objs for c in o.bound_box]
        ys = [(o.matrix_world @ mathutils.Vector(c)).y for o in objs for c in o.bound_box]
        return max(max(xs) - min(xs), max(ys) - min(ys))
    step = max(width(o) for o in layout) + 0.5
    for i, objs in enumerate(layout):
        dx, dy = (i % cols) * step, (i // cols) * step
        for o in objs:
            o.location.x += dx
            o.location.y += dy
    bpy.context.view_layer.update()  # matrix_world must reflect the moves above
    scene = bpy.context.scene
    # frame everything with an orthographic camera from a 3/4 front view
    import mathutils
    pts = [o.matrix_world @ mathutils.Vector(c) for objs in layout for o in objs for c in o.bound_box]
    lo = mathutils.Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
    hi = mathutils.Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    centre, size = (lo + hi) / 2, max((hi - lo).x, (hi - lo).z, (hi - lo).y)
    direction = mathutils.Vector((0.55, -1.0, 0.65)).normalized()
    bpy.ops.object.camera_add(location=centre + direction * size * 3)
    cam = bpy.context.active_object
    cam.rotation_euler = (-direction).to_track_quat("-Z", "Y").to_euler()
    cam.data.type = "ORTHO"
    cam.data.ortho_scale = size * 1.3
    cam.data.sensor_fit = "VERTICAL" if (hi - lo).z > (hi - lo).x else "HORIZONTAL"
    scene.camera = cam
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
