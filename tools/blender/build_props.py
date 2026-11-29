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
    "Mystery": (1.0, 0.78, 0.20), "MysteryDeep": (0.93, 0.50, 0.12), "Mark": (1.0, 1.0, 1.0), "Star": (1.0, 0.85, 0.30),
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
    if name in ("Glow", "Bulb", "ScanLine", "SirenRed", "SirenBlue"):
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


def torus(R, r, loc, material, rot=(0, 0, 0), arc_half=False, seg=(24, 8)):
    bpy.ops.mesh.primitive_torus_add(major_radius=R, minor_radius=r, major_segments=seg[0], minor_segments=seg[1], location=loc, rotation=rot)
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


PAL.update({"RockWarm": _lin("#b7b0a4"), "RockLight": _lin("#d6d0c5"), "RockDark": _lin("#9a9388"), "Moss": _lin("#8cc26a")})


def _boulder(top="RockLight"):
    ico(0.24, (0, 0, 0.13), "RockWarm", sub=2, scale=(1.25, 1.0, 0.72), jitter=0.06, smooth=True)
    ico(0.17, (0.02, -0.02, 0.24), top, sub=2, scale=(1.05, 0.9, 0.45), jitter=0.05, smooth=True)          # sunlit top
    ico(0.13, (0.27, -0.06, 0.07), "RockDark", sub=2, scale=(1.1, 0.95, 0.75), jitter=0.07, smooth=True)
    ico(0.08, (0.29, -0.08, 0.13), "RockLight", sub=1, scale=(0.9, 0.8, 0.4), jitter=0.05, smooth=True)
    for x, y, r in ((-0.3, -0.1, 0.05), (0.12, -0.25, 0.04), (-0.18, 0.2, 0.035)):
        ico(r, (x, y, r * 0.5), "RockLight", sub=1, scale=(1.2, 1, 0.7), jitter=0.1, smooth=True)


@asset
def rock():
    """Plain boulder pair with a few pebbles."""
    random.seed(5)
    _boulder()


@asset
def rock_flat():
    """Stack of flat river stones, like a little cairn by the path."""
    random.seed(8)
    ico(0.26, (0, 0, 0.05), "RockDark", sub=2, scale=(1.3, 1.05, 0.3), jitter=0.05, smooth=True)
    ico(0.19, (0.03, 0.02, 0.15), "RockWarm", sub=2, scale=(1.25, 1.0, 0.32), jitter=0.05, smooth=True)
    ico(0.12, (-0.01, 0.0, 0.23), "RockLight", sub=2, scale=(1.2, 1.0, 0.4), jitter=0.04, smooth=True)
    ico(0.1, (0.3, -0.12, 0.03), "RockLight", sub=1, scale=(1.3, 1.0, 0.35), jitter=0.06, smooth=True)
    ico(0.05, (-0.3, 0.12, 0.02), "RockWarm", sub=1, scale=(1.2, 1, 0.6), jitter=0.1, smooth=True)


@asset
def rock_moss():
    """The boulder with a moss cap and grass tufts — for shady / damp spots."""
    random.seed(5)
    _boulder()
    ico(0.13, (-0.04, 0.05, 0.3), "Moss", sub=2, scale=(1.2, 1.0, 0.35), jitter=0.08, smooth=True)
    for x, y in ((-0.25, 0.05), (0.15, 0.17)):
        for k in range(3):
            cone(0.025, 0.12, (x + k * 0.025, y, 0.05), "Leaf", verts=4, rot=((k - 1) * 0.35, 0, 0))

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
def cloud_wisp():
    # Two tapered streaks with a sliver of sky between them.
    for x, y, z, width, height in ((-0.38, 0, 0, 0.95, 0.14), (0.38, 0, 0.07, 0.70, 0.13),
                                   (0.62, 0.13, 0.36, 0.55, 0.09)):
        sphere(1, (x, y, z), "Cloud", scale=(width, 0.27, height), seg=14, rings=8)


@asset
def cloud_tower():
    for x, y, z, r in ((-0.47, 0, 0, 0.35), (0, 0, 0.09, 0.52),
                       (0.20, 0.04, 0.49, 0.41), (0.54, -0.03, 0.06, 0.30)):
        sphere(r, (x, y, z), "Cloud", scale=(1, 0.82, 1), seg=14, rings=8)


@asset
def cloud_bank():
    # A long low shelf with uneven rolls building up at one end.
    sphere(1, (0, 0, 0), "Cloud", scale=(1.43, 0.45, 0.23), seg=18, rings=8)
    for x, z, r in ((-0.85, 0.11, 0.29), (-0.38, 0.20, 0.42), (0.17, 0.14, 0.34), (0.70, 0.08, 0.23)):
        sphere(r, (x, -0.08, z), "Cloud", scale=(1.25, 1, 0.83), seg=14, rings=8)


PAL.update({
    "Pants": _lin("#3d4866"), "Belt": _lin("#4a3426"), "Collar": _lin("#fffaf0"),
})


def _split_faces(obj, extra, index_of):
    """Append materials `extra` to `obj` and give each face the index `index_of(local z)` (0 = keep)."""
    for name in extra:
        obj.data.materials.append(mat(name))
    for face in obj.data.polygons:
        face.material_index = index_of(face.center.z)


def _dress_villager():
    """Outfit for the generic villager: tee (stays `Body`, so it takes the team colour), trousers,
    belt, crew collar and chest badge (hands come with villager_base).

    Only re-materials / adds to villager_base's parts and never reshapes them: the personal pawns
    rely on that exact geometry. Body: sphere r=0.25 at z=0.32, scale (1, 0.9, 1.05).
    """
    for obj in _built:
        if obj.name.split(".")[0] == "Body":
            # waist at the ring boundary local z=-0.077, so the colour change is a clean line
            _split_faces(obj, ["Pants"], lambda z: int(z < -0.077))

    ring = body_ring
    ring(-0.077, 0.016, "Belt", flat=1.3)
    box((0.06, 0.02, 0.04), (0, -0.226, 0.32 - 0.077 * 1.05), "Gold", bevel=0.008)   # buckle
    ring(0.175, 0.024, "Collar", flat=0.7)                                          # crew neck, tucked under the chin
    # chest badge: a small gold disc just proud of the tee, left side of the chest
    x, z = 0.1, 0.06
    y = -0.9 * math.sqrt(0.25 ** 2 - z ** 2 - x ** 2)
    sphere(0.032, (x, y - 0.006, 0.32 + z * 1.05), "Gold", scale=(1, 0.35, 1), seg=12, rings=6)

# ---- outfit details for personal pawns ---------------------------------------------------------
# Staff pawns keep the torso/sleeves on the `Body` material (tinted with the team colour at runtime),
# so their outfits vary through details layered on top: neckline, hems, collars, jewellery,
# or an open jacket that leaves a team-coloured front showing. All assume villager_base's torso:
# sphere r=0.25 at z=0.32, scale (1, 0.9, 1.05); `local_z` is torso-local before scaling.
PAL.update({
    "RibDark": _lin("#2f3038"), "RibLight": _lin("#f1ece2"), "ShirtBlue": _lin("#bcd3ee"),
    "StripeNavy": _lin("#2c3550"), "Chain": _lin("#d9dde2"),
    "JacketBlack": _lin("#26262b"),
})


def body_ring(local_z, minor, material, flat=1.0):
    """A band sunk half into the torso at `local_z` (crew necks, hems)."""
    r = math.sqrt(0.25 ** 2 - local_z ** 2)
    band = torus(r, minor, (0, 0, 0.32 + local_z * 1.05), material, seg=(32, 8))
    band.scale = (1, 0.9, flat)
    return band


def _torso_front(x, z):
    """y of the torso's front surface at world (x, z)."""
    return -0.225 * math.sqrt(max(0.0, 1 - (x / 0.25) ** 2 - ((z - 0.32) / 0.2625) ** 2))


def _on_torso(points, depth, material, lift=0.004):
    """A flat XZ outline (world coords) extruded `depth` and laid onto the torso front."""
    obj = prism(points, depth, (0, 0, 0), material)
    for v in obj.data.vertices:
        v.co.y += _torso_front(v.co.x, v.co.z) - lift
    return obj


def crew_neck(material="RibDark"):
    body_ring(0.175, 0.022, material, flat=0.7)


def hem(material="RibDark"):
    """Ribbed sweater hem just above the feet."""
    body_ring(-0.17, 0.02, material, flat=1.4)


def shirt_collar(material="ShirtBlue"):
    """Shirt collar points folded out over a V-neck sweater."""
    for side in (-1, 1):
        _on_torso([(side * 0.02, 0.505), (side * 0.11, 0.515), (side * 0.085, 0.45),
                   (side * 0.02, 0.43)], 0.012, material)


def polo_collar(material="RibLight"):
    """Flat polo collar plus a short button placket."""
    crew_neck(material)
    for side in (-1, 1):
        _on_torso([(side * 0.015, 0.495), (side * 0.12, 0.505), (side * 0.10, 0.455),
                   (side * 0.015, 0.465)], 0.01, material)
    _on_torso([(-0.014, 0.48), (0.014, 0.48), (0.014, 0.40), (-0.014, 0.40)], 0.006, material, 0.002)


def necklace(material="Chain", pendant=None):
    """A fine bead chain hanging in a U on the chest (below the chin, so it stays visible),
    optionally with a small pendant at the bottom."""
    for i in range(15):
        x = -0.1 + 0.2 * i / 14
        z = 0.49 - 0.06 * (1 - (x / 0.1) ** 2)
        sphere(0.0065, (x, _torso_front(x, z) - 0.003, z), material, seg=8, rings=4)
    if pendant:
        sphere(0.014, (0, _torso_front(0, 0.418) - 0.006, 0.418), pendant,
               scale=(1, 0.6, 1.2), seg=10, rings=6)


def hoodie(strings="RibLight"):
    """A hood rolled behind the neck (team colour, like the top) with two drawstrings."""
    hood = torus(0.15, 0.045, (0, 0.05, 0.5), "Body", rot=(0.35, 0, 0), seg=(28, 10))
    hood.scale = (1.05, 0.95, 0.8)
    for x in (-0.045, 0.045):
        z = 0.43
        cyl(0.006, 0.09, (x, _torso_front(x, z) - 0.006, z), strings, verts=6)
        sphere(0.009, (x, _torso_front(x, 0.385) - 0.008, 0.385), strings, seg=8, rings=4)


def chest_pocket(material="RibDark"):
    """A small patch pocket on the left chest."""
    _on_torso([(0.055, 0.425), (0.125, 0.425), (0.125, 0.36), (0.055, 0.36)], 0.006, material, 0.003)


def open_jacket(material="JacketBlack"):
    """Re-material sleeves and torso sides as an open jacket; the front strip stays `Body`
    (team colour) as the top underneath. Adds notched lapels."""
    for obj in _built:
        name = obj.name.split(".")[0]
        if obj.data.materials and obj.data.materials[0].name == "Body" and name.startswith("Arm"):
            obj.data.materials[0] = mat(material)
        elif name == "Body":
            obj.data.materials.append(mat(material))
            for face in obj.data.polygons:
                x, y, z = face.center
                face.material_index = int(not (y < 0 and abs(x) < 0.06 + 0.04 * max(0, z - 0.1) / 0.15))
    for side in (-1, 1):
        _on_torso([(side * 0.06, 0.535), (side * 0.12, 0.505), (side * 0.104, 0.462),
                   (side * 0.13, 0.448), (side * 0.068, 0.37)], 0.012, material)


@asset
def villager():
    villager_base()
    _dress_villager()


def _villager_head(hair):
    sphere(0.36, (0, 0, 0.86), "Skin", seg=24, rings=16)
    # hair is a slightly larger sphere pushed back/up: it meets the face in one clean round hairline
    if hair:
        sphere(0.38, (0, 0.045, 0.93), "Hair", seg=24, rings=16, name="Hair")
    for x in (-0.12, 0.12):
        sphere(0.045, (x, -0.345, 0.84), "Eye", scale=(0.8, 0.5, 1.1), seg=10, rings=6)
        sphere(0.05, (x * 1.6, -0.3, 0.75), "Cheek", scale=(1, 0.4, 0.6), seg=10, rings=6)


def villager_base(hair=True, sprout=True):
    """Little round villager: big head, tiny body, stubby feet.

    Personal pawns (tools/blender/people/<id>.py) call this with hair=False / sprout=False and add their own
    hair, glasses, beard ... on top. Head: sphere r=0.36 centred at (0, 0, 0.86), face toward -Y.
    """
    for x in (-0.11, 0.11):
        sphere(0.08, (x, -0.02, 0.06), "Shoe", scale=(1, 1.3, 0.7), name="FootL" if x > 0 else "FootR")
    sphere(0.25, (0, 0, 0.32), "Body", scale=(1, 0.9, 1.05), name="Body")
    for x in (-0.25, 0.25):
        sphere(0.08, (x, 0, 0.40), "Body", scale=(0.8, 0.8, 1.2), name="ArmL" if x > 0 else "ArmR")
    # hands: just below/outside each arm so they clear the torso's bulge. Named Hand*, not Arm*:
    # personal pawns re-material every Arm* part as a sleeve. Export joins them into their arm.
    for x in (-0.29, 0.29):
        sphere(0.05, (x, -0.02, 0.345), "Skin", scale=(0.9, 0.9, 1), seg=12, rings=8,
               name="HandL" if x > 0 else "HandR")
    _villager_head(hair)
    if sprout:  # a little AC charm on top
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
    """Mystery cube: a deep-orange beveled core, a raised golden panel on each of the six faces, and
    a white ? on every panel, so it reads from any angle while it spins and bobs."""
    h, cz = 0.25, 0.45
    box((2 * h, 2 * h, 2 * h), (0, 0, cz), "MysteryDeep", bevel=0.08)
    p, t, mark = 0.36, 0.03, 0.3  # panel width, panel thickness, ? size
    faces = [  # (outward normal, rotation that turns the text to face it)
        ((0, -1, 0), (math.pi / 2, 0, 0)), ((0, 1, 0), (math.pi / 2, 0, math.pi)),
        ((1, 0, 0), (math.pi / 2, 0, math.pi / 2)), ((-1, 0, 0), (math.pi / 2, 0, -math.pi / 2)),
        ((0, 0, 1), (0, 0, 0)), ((0, 0, -1), (math.pi, 0, 0)),
    ]
    for n, rot in faces:
        size = tuple(t if c else p for c in n)
        box(size, tuple(c * (h + t / 2 - 0.005) for c in n[:2]) + (cz + n[2] * (h + t / 2 - 0.005),),
            "Mystery", bevel=0.012)
        off = h + t + 0.012
        text_mesh("?", mark, 0.012, (n[0] * off, n[1] * off, cz + n[2] * off), "Mark", rot=rot)


@asset
def game_star():
    o = star_mesh(0.3, 0.13, 0.12, (0, 0, 0.55), "Star")
    o.rotation_euler = (math.pi / 2, 0, 0)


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
    """Brand centrepiece: just the astra wordmark (it floats above astra_stage on the main screen)."""
    logo_curve(1.0, 0.09, (0, 0, 0.55), "Brand")


PAL.update({"BrandLight": _lin("#8b74ff"), "BrandPale": _lin("#d9d2ff"), "StageStone": _lin("#e6e0d6")})


@asset
def astra_stage():
    """Two-tier rounded stage the wordmark hovers over: white plinth with an indigo band and gold edge,
    a glowing pad under the letters, flower beds either side of the front steps, uplights, hedges."""
    box((4.7, 1.35, 0.12), (0, 0.1, 0.06), "StageStone", bevel=0.25)                  # lower tier
    box((4.0, 0.78, 0.18), (0, 0.18, 0.21), "Plinth", bevel=0.14)                     # upper tier
    box((4.03, 0.81, 0.045), (0, 0.18, 0.21), "Brand", bevel=0.12)                    # indigo band
    box((3.96, 0.74, 0.02), (0, 0.18, 0.305), "Gold", bevel=0.1)                       # gold rim
    box((3.7, 0.5, 0.02), (0, 0.18, 0.315), "BrandPale", bevel=0.08)                  # pad under the letters
    for k in range(2):                                                                # front steps
        box((0.9 - k * 0.12, 0.16, 0.08), (0, -0.62 + k * 0.12, 0.04 + k * 0.08), "StageStone", bevel=0.02)
    petals = ("PetalPink", "PetalYellow", "PetalWhite", "PetalBlue")
    for side in (-1, 1):                                                              # flower beds
        cx = side * 1.35
        box((1.5, 0.24, 0.1), (cx, -0.4, 0.17), "Wood", bevel=0.02)
        box((1.42, 0.18, 0.04), (cx, -0.4, 0.22), "Trunk")
        for i in range(9):
            x = cx - 0.62 + i * 0.155
            ico(0.06, (x, -0.38, 0.27), "Leaf" if i % 2 else "LeafLight", sub=1, jitter=0.1)
            n = len(_built)
            _flower(petals[(i + (side > 0)) % 4])
            for o in _built[n:]:
                o.scale = (0.55, 0.55, 0.55)
                o.location = (x + o.location.x * 0.55 + 0.03, -0.42 + o.location.y * 0.55, 0.22 + o.location.z * 0.55)
        for x in (cx - 0.55, cx + 0.55):                                              # uplights on the lower tier
            cyl(0.045, 0.05, (x, -0.6, 0.145), "Lamp", verts=10)
            cyl(0.03, 0.02, (x, -0.6, 0.175), "Bulb", verts=10)
        ico(0.2, (side * 2.15, 0.15, 0.25), "Leaf", sub=2, scale=(1, 1.4, 0.9), jitter=0.06)  # end hedges
        ico(0.13, (side * 2.2, 0.0, 0.36), "LeafLight", sub=2, jitter=0.06)
        cyl(0.06, 0.5, (side * 1.95, 0.45, 0.37), "Plinth", verts=12)                # little end posts with orbs
        sphere(0.09, (side * 1.95, 0.45, 0.68), "BrandLight", seg=14, rings=10)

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
def taipei_port():
    """South-shore container terminal. Local Z=0 is the ship's waterline."""
    quay = 1.14
    # Recess the retaining block beneath the paving; only Stone forms the deck surface.
    box((9.2, 3.1, 1.25), (0, 0, quay - 0.725), "Trim", bevel=0.075)
    box((9.25, 3.14, 0.10), (0, 0, quay - 0.05), "Stone", bevel=0.04)
    for x in (-4, -2, 0, 2, 4):
        box((0.20, 0.16, 0.54), (x, -1.59, 0.65), "Tyre", bevel=0.035)
        cyl(0.08, 0.15, (x, -1.39, quay + 0.075), "Slate", verts=10)

    def container(x, y, bottom, paint):
        box((1.08, 0.43, 0.43), (x, y, bottom + 0.215), paint, bevel=0.018)
        for rib in (-0.38, -0.19, 0, 0.19, 0.38):
            box((0.027, 0.46, 0.365), (x + rib, y, bottom + 0.215), paint)

    for i, color in enumerate(("Brick", "OffGlassA", "Teal", "Brick", "TeaGreen", "AptPeach")):
        x = -3.35 + i * 1.23
        container(x, 0.42, quay, color)
        container(x, 0.98, quay, "OffGlassA" if i % 2 else "TeaGreen")
        if i in (0, 1, 4):
            container(x, 0.42, quay + 0.43, "TeaGreen" if i == 1 else "Brick")

    # Ship-to-shore gantries straddle the crane rails and reach across the berth.
    for y in (-1.17, 0):
        box((8.55, 0.045, 0.045), (0, y, quay + 0.022), "Slate")
    for x in (-2.35, 1.65):
        top = 3.40
        for dx in (-0.46, 0.46):
            leg_x = x + dx
            for y in (-1.17, 0):
                box((0.32, 0.21, 0.16), (leg_x, y, quay + 0.11), "Slate", bevel=0.035)
                box((0.12, 0.14, top - quay), (leg_x, y, (top + quay) / 2), "Crane")
            box((0.13, 4.12, 0.15), (leg_x, -1.53, top), "Crane")
            _tube([(leg_x, 0, top), (leg_x, -0.98, top + 0.75), (leg_x, -3.51, top)], 0.045, "CraneDark")
            _tube([(leg_x, 0, quay + 0.20), (leg_x, -1.17, top - 0.22)], 0.042, "Crane")
        for y in (0, -1.17, -3.51):
            box((1.03, 0.12, 0.15), (x, y, top), "Crane")
        box((0.96, 0.34, 0.18), (x, -2.59, top - 0.12), "Slate")
        for dx in (-0.37, 0.37):
            cyl(0.013, 0.77, (x + dx, -2.59, top - 0.59), "ShopFrame", verts=6)
        box((1, 0.30, 0.10), (x, -2.59, top - 1.00), "Crane")

    # Taper the keel below the waterline and sharpen the bow at the east end.
    ship_y = -2.62
    outline = [(-3.46,-0.40), (-3.16,-0.61), (2.50,-0.61), (3.04,-0.41), (3.62,0),
               (3.04,0.41), (2.50,0.61), (-3.16,0.61), (-3.46,0.40)]
    n = len(outline)
    verts = [(x * scale, ship_y + y * scale, z) for scale, z in ((0.86,-0.28), (1,0.45)) for x,y in outline]
    faces = [tuple(reversed(range(n))), tuple(range(n, 2*n))]
    faces += [(i, (i+1)%n, (i+1)%n+n, i+n) for i in range(n)]
    mesh = bpy.data.meshes.new("Freighter hull")
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    hull = bpy.data.objects.new("Freighter hull", mesh)
    bpy.context.collection.objects.link(hull)
    _finish(hull, "GoNavy", False, None)
    mesh.materials.append(mat("Deck"))
    mesh.polygons[1].material_index = 1
    for i, color in enumerate(("Teal", "Brick", "OffGlassA", "AptPeach")):
        x = -1.56 + i * 1.13
        for y in (-0.24, 0.24):
            container(x, ship_y + y, 0.45, color)
        if i in (0, 2):
            container(x, ship_y + 0.24, 0.88, "Brick")
    box((0.74, 0.88, 0.67), (-2.69, ship_y, 0.78), "ShopCream", bevel=0.035)
    box((0.83, 0.98, 0.18), (-2.69, ship_y, 1.15), "WinDark", bevel=0.03)
    box((0.90, 1.01, 0.07), (-2.69, ship_y, 1.27), "ShopCream", bevel=0.025)
    cyl(0.13, 0.28, (-2.87, ship_y, 1.44), "BrickRoof", verts=10)
    text_mesh("TAIPEI PORT", 0.25, 0.003, (0, -1.56, 0.86), "ShopCream")


@asset
def taipei_dome():
    """A low silver stadium shell above a recessed, glazed concourse."""
    PAL.update({"DomeSilver": _lin("#d4dae0"), "DomePanel": _lin("#c6cdd3"),
                "DomeSeam": _lin("#a7b1ba")})
    for radius_x, radius_y, z, height, material in (
        (2.11, 1.70, 0.06, 0.12, "Stone"),
        (1.92, 1.48, 0.33, 0.43, "OffFrame"),
        (1.96, 1.52, 0.54, 0.08, "Trim"),
        (1.85, 1.43, 0.72, 0.33, "OffGlassA"),
    ):
        tier = cyl(1, height, (0, 0, z), material, verts=48)
        tier.scale = (radius_x, radius_y, 1)
    for k in range(32):
        a = k * math.tau / 32
        box((0.045, 0.055, 0.34), (1.85 * math.cos(a), 1.43 * math.sin(a), 0.72),
            "OffFrame", rot=(0, 0, a))
    # Entrance portals and a shallow canopy along the street-facing edge.
    for x in (-0.48, -0.16, 0.16, 0.48):
        y = -1.48 * math.sqrt(1 - (x / 1.92) ** 2)
        box((0.26, 0.12, 0.32), (x, y, 0.28), "WinDark")
    box((1.50, 0.38, 0.075), (0, -1.46, 0.47), "ShopCream", bevel=0.032)

    # Sweep curved panel strips across the crown. The shell dips at one end,
    # exposing a slim band of glazing under the eave.
    def surface(u, v):
        w = math.sqrt(max(0, 1 - u * u))
        crown = w * math.sin(v)
        return (2.07 * u + 0.10 * crown, 1.58 * w * math.cos(v),
                0.86 + 0.09 * u + 1.06 * crown)

    strips, slices = 28, 28
    verts = [surface(-1, 0)]
    for i in range(1, strips):
        u = -math.cos(i * math.pi / strips)
        verts.extend(surface(u, j * math.pi / slices) for j in range(slices + 1))
    verts.append(surface(1, 0))
    faces = [(0, 1 + j + 1, 1 + j) for j in range(slices)]
    for i in range(strips - 2):
        for j in range(slices):
            p = 1 + i * (slices + 1) + j
            faces.append((p, p + 1, p + slices + 2, p + slices + 1))
    last = len(verts) - slices - 2
    faces.extend((last + j, last + j + 1, len(verts) - 1) for j in range(slices))
    mesh = bpy.data.meshes.new("Silver panel roof")
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    roof = bpy.data.objects.new("Silver panel roof", mesh)
    bpy.context.collection.objects.link(roof)
    _finish(roof, "DomeSilver", True, None)
    mesh.materials.append(mat("DomePanel"))
    for face in mesh.polygons:
        face.material_index = int((face.index // slices) % 6 == 0)
    for i in range(3, strips, 3):
        u = -math.cos(i * math.pi / strips)
        _tube([surface(u, j * math.pi / slices) for j in range(slices + 1)], 0.009, "DomeSeam")
    for v in (0, math.pi):
        _tube([surface(-math.cos(i * math.pi / strips), v) for i in range(strips + 1)], 0.022, "Trim")


@asset
def miramar():
    """Shopping centre and the fixed A-frames of its rooftop Ferris wheel."""
    box((3.75, 2.32, 0.12), (0, 0, 0.06), "Stone", bevel=0.035)
    box((3.55, 2.10, 0.88), (0, 0, 0.54), "ShopCream", bevel=0.06)
    for z in (0.31, 0.72):
        box((3.39, 2.13, 0.24), (0, 0, z), "OffGlassB", bevel=0.035)
    for x in (-1.5, -0.9, -0.3, 0.3, 0.9, 1.5):
        box((0.075, 0.07, 0.83), (x, -1.06, 0.54), "ShopCream")
    box((1.38, 0.34, 0.065), (0, -1.14, 0.56), "TeaGreen", bevel=0.02)
    box((3.68, 2.20, 0.10), (0, 0, 0.99), "OffFrame", bevel=0.035)
    for side in (-1, 1):
        for foot in (-1.02, 1.02):
            box((0.32, 0.26, 0.11), (foot, side * 0.60, 1.09), "Trim")
            _tube([(foot, side * 0.60, 1.13), (0, side * 0.34, 3.12)], 0.073, "Teal")
    cyl(0.14, 0.83, (0, 0, 3.12), "OffFrame", verts=16, rot=(math.pi / 2, 0, 0))


@asset
def miramar_wheel():
    """Twin rims around a local-origin axle, exported into Three.js's XY plane."""
    for y in (-0.12, 0.12):
        torus(1.65, 0.044, (0, y, 0), "TeaGreen", rot=(math.pi / 2, 0, 0), seg=(64, 6))
        torus(1.42, 0.025, (0, y, 0), "OffFrame", rot=(math.pi / 2, 0, 0), seg=(64, 6))
        for k in range(16):
            angle = k * math.tau / 16
            x, z = math.cos(angle), math.sin(angle)
            _tube([(0, y, 0), (1.65 * x, y, 1.65 * z)], 0.018, "Teal")
            half = angle + math.pi / 16
            _tube([(1.65 * x, y, 1.65 * z), (1.42 * math.cos(half), y, 1.42 * math.sin(half))],
                  0.015, "OffFrame")
            if y < 0:
                cyl(0.032, 0.31, (1.65 * x, 0, 1.65 * z), "Brass", verts=8, rot=(math.pi / 2, 0, 0))


@asset
def miramar_cabin():
    """Origin at the suspension pin, with the glazed cabin hanging below it."""
    cyl(0.027, 0.13, (0, 0, -0.06), "ShopFrame", verts=8)
    box((0.25, 0.21, 0.055), (0, 0, -0.12), "Body", bevel=0.016)
    box((0.22, 0.18, 0.15), (0, 0, -0.21), "OffGlassA", bevel=0.025)
    box((0.25, 0.21, 0.09), (0, 0, -0.30), "Body", bevel=0.022)


@asset
def north_gate():
    """Cheng'en Gate: stone barrel vault, enclosed brick tower and a swallowtail ridge."""
    box((3.40, 2.35, 0.08), (0, 0, 0.04), "Stone", bevel=0.04)
    radius, spring = 0.46, 0.64
    angles = [math.pi * i / 12 for i in range(13)]
    arch = [(radius * math.cos(a), spring + radius * math.sin(a)) for a in angles]
    outline = [(1.46, 0.08), (radius, 0.08), *arch, (-radius, 0.08),
               (-1.46, 0.08), (-1.46, 1.49), (1.46, 1.49)]
    prism(outline, 1.62, (0, 0, 0), "OffBase")
    # Stagger stone joints on both faces; leave the vault and its brick surround clear.
    for side in (-1, 1):
        for row in range(5):
            z = 0.21 + row * 0.275
            for pier in (-1, 1):
                split = 0.91 if row % 2 else 1.16
                for left, right in ((0.60, split), (split, 1.46)):
                    box((right - left - 0.014, 0.036, 0.266),
                        (pier * (left + right) / 2, side * 0.818, z),
                        "RHBase" if (pier + row + int(left > 0.6)) % 3 else "Trim", bevel=0.009)
        for x in (-0.53, 0.53):
            box((0.14, 0.09, spring - 0.08), (x, side * 0.825, (spring + 0.08) / 2), "Brick")
        for a, b in zip(angles, angles[1:]):
            wedge = [(r * math.cos(t), spring + r * math.sin(t))
                     for r, t in ((radius, a), (0.60, a), (0.60, b - 0.015), (radius, b - 0.015))]
            prism(wedge, 0.09, (0, side * 0.825, 0), "Brick")
    box((2.98, 1.69, 0.08), (0, 0, 1.49), "Trim")
    box((2.81, 1.55, 0.75), (0, 0, 1.90), "Brick", bevel=0.025)
    for side in (-1, 1):
        for x in (-0.88, 0.88):
            box((0.22, 0.05, 0.23), (x, side * 0.78, 1.94), "BrickRoof")
            box((0.16, 0.055, 0.17), (x, side * 0.79, 1.94), "ShopFrame")
        cyl(0.143, 0.06, (0, side * 0.78, 1.94), "BrickRoof", verts=20, rot=(math.pi / 2, 0, 0))
        cyl(0.110, 0.07, (0, side * 0.79, 1.94), "ShopFrame", verts=20, rot=(math.pi / 2, 0, 0))
    # One hipped skirt surrounds the gabled upper roof.
    skirt = []
    for w, d, z, lift in ((1.59, 0.98, 2.28, 0.09), (1.18, 0.54, 2.49, 0.025)):
        skirt.extend([(x * w, y * d, z + abs(x * y) * lift)
                      for x, y in ((-1,-1), (0,-1), (1,-1), (1,0), (1,1), (0,1), (-1,1), (-1,0))])
    mesh = bpy.data.meshes.new("Hipped eaves")
    mesh.from_pydata(skirt, [], [tuple(reversed(range(8))), tuple(range(8, 16)),
                                 *((i, (i+1)%8, (i+1)%8+8, i+8) for i in range(8))])
    mesh.update()
    roof = bpy.data.objects.new("Hipped eaves", mesh)
    bpy.context.collection.objects.link(roof)
    _finish(roof, "BrickRoof", False, None)
    prism([(-0.57, 2.48), (0, 2.90), (0.57, 2.48)], 2.37, (0, 0, 0), "BrickRoof",
          rot=(0, 0, math.pi / 2))
    for sx in (-1, 1):
        for sy in (-1, 1):
            _tube([(sx * 1.18, 0, 2.90), (sx * 1.18, sy * 0.54, 2.52),
                   (sx * 1.59, sy * 0.98, 2.38)], 0.032, "AptPeach")
    _tube([(-1.39, 0, 3.08), (-1.30, 0, 2.97), (-1.14, 0, 2.91), (1.14, 0, 2.91),
           (1.30, 0, 2.97), (1.39, 0, 3.08)], 0.043, "AptPeach")


@asset
def grand_hotel():
    """A palace-roofed hotel with red colonnades and recessed guest-room balconies."""
    box((3.60, 2.35, 0.15), (0, 0, 0.075), "Stone", bevel=0.035)
    box((3.17, 1.82, 0.52), (0, 0, 0.41), "TempleCream", bevel=0.025)
    for x in (-1.22, -0.78, -0.25, 0.25, 0.78, 1.22):
        box((0.37, 0.045, 0.44), (x, -0.92, 0.37), "ShopFrame")
    for step in range(3):
        box((1.42, 0.13, 0.05 * (step + 1)), (0, -1.40 + step * 0.12, 0.025 * (step + 1)), "Stone")
    box((1.70, 0.58, 0.10), (0, -1.03, 0.68), "TempleRoof", bevel=0.035)
    for x in (-0.73, 0.73):
        cyl(0.065, 0.52, (x, -1.22, 0.40), "TempleRed", verts=12)

    floors, pitch = 7, 0.39
    height = floors * pitch
    box((2.95, 1.62, height), (0, 0, 0.69 + height / 2), "WinDark")
    for level in range(floors):
        z = 0.69 + level * pitch
        box((3.42, 2.06, 0.075), (0, 0, z), "BrickRoof")
        for side in (-1, 1):
            # Solid balcony skirts and a fine cap stand out against the shaded rooms.
            box((3.39, 0.065, 0.09), (0, side * 0.99, z + 0.071), "AptPeach")
            box((3.42, 0.075, 0.032), (0, side * 0.99, z + 0.13), "ShopCream")
            box((0.065, 1.98, 0.09), (side * 1.66, 0, z + 0.071), "AptPeach")
            box((0.075, 2.04, 0.032), (side * 1.66, 0, z + 0.13), "ShopCream")
    for side in (-1, 1):
        for x in (-1.62, -1.08, -0.54, 0, 0.54, 1.08, 1.62):
            cyl(0.062, height + 0.10, (x, side * 1.025, 0.69 + height / 2), "TempleRed", verts=10)
        for y in (-0.50, 0, 0.50):
            cyl(0.06, height, (side * 1.66, y, 0.69 + height / 2), "TempleRed", verts=10)
    eave = 0.69 + height
    box((3.54, 2.18, 0.14), (0, 0, eave), "TempleRed", bevel=0.025)
    box((3.62, 2.22, 0.05), (0, 0, eave + 0.085), "TempleTeal")

    # The roof pitch steepens toward the ridge; the four outer corners sweep up.
    rings = []
    for w, d, h, lift in ((2.03, 1.32, 0.10, 0.16), (1.70, 1.02, 0.23, 0.06),
                          (1.38, 0.62, 0.43, 0.02), (1.03, 0.055, 0.82, 0.025)):
        rings.append([(x * w, y * d, eave + h + abs(x * y) * lift)
                      for x, y in ((-1,-1), (0,-1), (1,-1), (1,0), (1,1), (0,1), (-1,1), (-1,0))])
    faces = [(i, (i + 1) % 8, (i + 1) % 8 + 8, i + 8) for i in range(8)]
    sides = [tuple(v + row * 8 for v in face) for row in range(3) for face in faces]
    mesh = bpy.data.meshes.new("Palace roof")
    mesh.from_pydata([p for ring in rings for p in ring], [], [tuple(reversed(range(8))), *sides, tuple(range(24, 32))])
    mesh.update()
    roof = bpy.data.objects.new("Palace roof", mesh)
    bpy.context.collection.objects.link(roof)
    _finish(roof, "TempleRoof", False, None)
    for corner in (0, 2, 4, 6):
        _tube([ring[corner] for ring in rings], 0.042, "TempleRoofEnd")
    _tube([(-1.18, 0, eave + 0.94), (-1.02, 0, eave + 0.86), (1.02, 0, eave + 0.86),
           (1.18, 0, eave + 0.94)], 0.055, "TempleRoofEnd")


@asset
def liberty_square():
    """Liberty Square's five-bay gate and the memorial hall share one city block."""
    blue = "MemorialBlue"
    PAL[blue] = _lin("#416493")
    ivory = "Grille"
    box((3.70, 4.16, 0.08), (0, 0, 0.04), "Stone", bevel=0.04)
    box((1.36, 2.68, 0.025), (0, -0.61, 0.092), "StoreCream")
    for x in (-1.29, 1.29):
        box((0.66, 1.13, 0.045), (x, -0.51, 0.106), "OffFrame", bevel=0.02)
        box((0.57, 1.04, 0.06), (x, -0.51, 0.15), "Hill", bevel=0.025)

    hall_y = 1.0
    box((2.58, 1.84, 0.23), (0, hall_y, 0.20), "OffFrame", bevel=0.04)
    box((2.38, 1.68, 0.14), (0, hall_y, 0.38), ivory, bevel=0.025)
    for step in range(6):
        height = 0.055 * (step + 1)
        box((1.26, 0.115, height), (0, -0.42 + step * 0.112, 0.105 + height / 2), "StoreCream")
    box((1.74, 1.44, 1.09), (0, hall_y, 0.99), ivory, bevel=0.04)
    for x in (-0.48, 0, 0.48):
        box((0.33, 0.05, 0.55), (x, 0.27, 0.735), "ShopFrame")
        _arch(x, 0.27, 1.01, 0.165, "ShopFrame", depth=0.05)
    for side in (-1, 1):
        for y in (0.58, 1.0, 1.42):
            box((0.035, 0.18, 0.41), (side * 0.871, y, 1.02), "WinDark")
    # Stacked octagonal roof profiles with a shallow lower pitch and gold finial.
    z = 1.51
    for lower, upper, h, material in (
        (1.25, 1.25, 0.055, "OffFrame"), (1.27, 0.99, 0.10, blue),
        (0.99, 0.82, 0.18, blue), (0.82, 0.82, 0.10, ivory),
        (1.03, 0.67, 0.13, blue), (0.67, 0.36, 0.23, blue),
        (0.36, 0.07, 0.29, blue), (0.10, 0.045, 0.12, "Brass"),
    ):
        cyl(lower, h, (0, hall_y, z + h / 2), material, verts=8, r2=upper,
            rot=(0, 0, math.pi / 8))
        z += h
    sphere(0.064, (0, hall_y, z), "Brass", seg=10, rings=6)

    gate_y = -1.64
    posts = (-1.55, -1.00, -0.46, 0.46, 1.00, 1.55)
    for x in posts:
        h = 0.93 if abs(x) < 0.5 else 0.70 if abs(x) < 1.1 else 0.57
        box((0.18, 0.25, 0.10), (x, gate_y, 0.14), "Stone", bevel=0.015)
        box((0.12, 0.17, h), (x, gate_y, 0.18 + h / 2), ivory, bevel=0.012)
    for i, (left, right) in enumerate(zip(posts, posts[1:])):
        x, width = (left + right) / 2, right - left
        top = (0.72, 0.88, 1.15, 0.88, 0.72)[i]
        radius = (width - 0.12) / 2
        arch = [(radius * math.cos(a * math.pi / 12), top - 0.27 + 0.17 * math.sin(a * math.pi / 12))
                for a in range(13)]
        prism(arch + [(-radius, top), (radius, top)], 0.16, (x, gate_y, 0), ivory)
        # Upturned ends above each opening, with a second smaller central eave.
        tiers = 2 if i == 2 else 1
        for tier in range(tiers):
            w = width * (0.65 if tier else 0.80)
            profile = [(-w, 0.065), (-w * 0.70, 0.07), (-w * 0.45, 0.16),
                       (w * 0.45, 0.16), (w * 0.70, 0.07), (w, 0.065),
                       (w * 0.84, 0), (-w * 0.84, 0)]
            prism(profile, 0.30 - tier * 0.05, (x, gate_y, top + tier * 0.16), blue)
    # Four seal-like characters on the central plaque, drawn on a small stroke grid.
    glyphs = [
        [[(2, 7), (1, 6)], [(0, 0), (0, 6), (4, 6), (4, 0), (0, 0)], [(0, 4), (4, 4)], [(0, 2), (4, 2)]],
        [[(0, 0), (0, 5), (4, 5), (4, 0), (0, 0)], [(0, 2.5), (4, 2.5)], [(2, 7), (2, 0)]],
        [[(2, 7), (3, 6)], [(5, 6), (0.5, 6), (0.5, 2), (0, 0)], [(1, 5), (5, 5)], [(2, 6), (2, 4), (4, 4), (4, 6)], [(1.5, 1), (1.5, 3.5), (4.5, 3.5), (4.5, 1), (1.5, 1)], [(3, 3.5), (3, 1)], [(1.5, 2.3), (4.5, 2.3)], [(2, 1), (1, 0)], [(4, 1), (5, 0)]],
        [[(0, 4), (1.7, 4)], [(1, 6), (1, 1.5)], [(0, 1), (1.7, 2)], [(2.3, 4), (2.3, 6.5), (5, 6.5), (5, 4), (2.3, 4)], [(2.3, 5.3), (5, 5.3)], [(2, 3.3), (5.5, 3.3)], [(3, 3.3), (2, 1.8)], [(2.7, 2.4), (5.2, 2.4), (4.8, 0), (4, 0)], [(3.5, 2.4), (2, 0.5)], [(4.5, 2.4), (3, 0)]],
    ]
    box((0.56, 0.025, 0.145), (0, gate_y - 0.09, 1.09), "OffFrame")
    for i, strokes in enumerate(glyphs):
        for stroke in strokes:
            _tube([(-0.245 + i * 0.128 + u * 0.018, gate_y - 0.106, 1.038 + v * 0.015)
                   for u, v in stroke], 0.006, "ShopFrame")


@asset
def tao_zhu_yin_yuan():
    """Garden apartments with paired cantilevered terraces and a quarter-turn profile."""
    box((2.18, 1.58, 0.12), (0, 0, 0.06), "Trim", bevel=0.045)
    box((1.70, 1.10, 0.44), (0, 0, 0.34), "AptTile", bevel=0.035)
    box((1.14, 0.04, 0.36), (0, -0.56, 0.30), "WinDark")
    box((0.04, 0.05, 0.36), (0, -0.58, 0.30), "Trim")
    box((1.50, 0.34, 0.07), (0, -0.58, 0.52), "TeaGreen", bevel=0.02)
    for x in (-0.69, 0.69):
        box((0.08, 0.08, 0.38), (x, -0.67, 0.31), "AptTile")

    for level in range(7):
        angle = math.radians(-40 + level * 15)
        z = 0.56 + level * 0.40
        # Build in floor-local coordinates so the windows and gardens follow the slab.
        start = len(_built)
        # Trace both lobes as one deck, with a shallow waist between the wings.
        join = math.acos(-0.51 / 0.82)
        outline = []
        for side in (1, -1):
            for step in range(20):
                arc = -join + 2 * join * step / 20
                outline.append((side * (0.51 + 0.82 * math.cos(arc)),
                                side * 0.56 * math.sin(arc)))
        for dz, scale, depth, material in (
            (0.045, 1.0, 0.09, "ShopCream"), (0.095, 0.96, 0.018, "Trim")
        ):
            deck = prism(outline, depth, (0, 0, z + dz), material, rot=(math.pi / 2, 0, 0))
            deck.scale = (scale, 1, scale)
        for side in (-1, 1):
            # The terrace tips stay open beyond the apartment glazing.
            pot_x = side * 1.02
            cyl(0.16, 0.09, (pot_x, 0, z + 0.15), "AptPeach", verts=10)
            ico(0.16, (pot_x, 0, z + 0.28), "Plant", sub=1, scale=(1, 0.9, 1))
            ico(0.105, (pot_x - 0.08 * side, 0.12, z + 0.24), "HillLight", sub=1)
        box((1.60, 0.76, 0.31), (0, 0, z + 0.245), "OffGlassB", bevel=0.025)
        for y in (-0.385, 0.385):
            for x in (-0.75, -0.36, 0, 0.36, 0.75):
                box((0.045, 0.028, 0.31), (x, y, z + 0.245), "OffFrame")
        if level == 6:
            box((1.68, 0.84, 0.075), (0, 0, z + 0.43), "ShopCream", bevel=0.025)
            box((0.68, 0.46, 0.15), (0, 0, z + 0.54), "AptTile", bevel=0.02)
            box((0.80, 0.54, 0.06), (0, 0, z + 0.64), "TeaGreen", bevel=0.02)
        for part in _built[start:]:
            x, y, height = part.location
            part.location = (x * math.cos(angle) - y * math.sin(angle),
                             x * math.sin(angle) + y * math.cos(angle), height)
            part.rotation_euler.z += angle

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
    "TempleRed": "#d9614f", "TempleRoof": "#f2a73b", "TempleRoofEnd": "#f7c35c", "TempleCream": "#f1e1c0", "TempleTeal": "#5fa894", "Stone": "#d8d0c4",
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
    # roof: ridge along X, gently concave slopes front and back, a row of round tile rolls on each slope
    z, Y, H, Lx = 1.33, 1.38, 0.78, 3.3
    prof = lambda y: H * (1 - abs(y) / Y) ** 1.35                                 # concave slope height
    ys = [-Y + Y * k / 8 for k in range(9)]
    outline = [(y, z + prof(y)) for y in ys] + [(-y, z + prof(y)) for y in reversed(ys[:-1])]
    roof = prism([(y, zz) for y, zz in outline], Lx, (0, 0.15, 0), "TempleRoof")
    roof.rotation_euler = (0, 0, math.pi / 2)                                       # outline (y, z) → ridge along X
    box((Lx + 0.06, 2 * Y + 0.06, 0.1), (0, 0.15, z - 0.03), "TempleRed", bevel=0.02)  # red eave board
    n = 14
    for side in (-1, 1):
        for i in range(n):
            x = -Lx / 2 + 0.12 + i * (Lx - 0.24) / (n - 1)
            pts = [(x, 0.15 + side * (Y * t), z + prof(Y * t) + 0.045) for t in (1.0, 0.75, 0.5, 0.25, 0.04)]
            _tube(pts, 0.055, "TempleRoof")
            if side < 0:
                cyl(0.062, 0.05, (x, 0.15 - Y - 0.01, z + 0.045), "TempleRoofEnd", verts=12, rot=(math.pi / 2, 0, 0), smooth=True)
    # ridge: cream beam with a teal / red tile band, swallowtail ends sweeping up and out
    rz = z + H + 0.04
    box((2.7, 0.2, 0.18), (0, 0.15, rz + 0.06), "TempleCream", bevel=0.04)
    for i in range(12):
        box((0.16, 0.03, 0.08), (-1.1 + i * 0.2, 0.04, rz + 0.06), "TempleTeal" if i % 2 else "TempleRed", bevel=0.01)
    for sx in (-1, 1):
        tail = [(sx * 1.3, 0.15, rz + 0.06), (sx * 1.52, 0.15, rz + 0.09), (sx * 1.68, 0.15, rz + 0.2), (sx * 1.76, 0.15, rz + 0.36), (sx * 1.78, 0.15, rz + 0.46)]
        _tube(tail, 0.09, "TempleCream")
        _tube([(x, y - 0.06, zz - 0.02) for x, y, zz in tail[1:]], 0.05, "TempleRed")
        # verge trim down both gable edges, curling up at the eave corners
        for side in (-1, 1):
            edge = [(sx * (Lx / 2 + 0.02), 0.15 + side * Y * t, z + prof(Y * t) + 0.07) for t in (0.02, 0.3, 0.6, 0.9)]
            edge += [(sx * (Lx / 2 + 0.06), 0.15 + side * (Y + 0.06), z + 0.12), (sx * (Lx / 2 + 0.12), 0.15 + side * (Y + 0.1), z + 0.26)]
            _tube(edge, 0.055, "TempleCream")
    # centre: lotus fan, flaming pearl
    for k in range(5):
        a = math.radians(-60 + k * 30)
        sphere(0.11, (math.sin(a) * 0.2, 0.12, rz + 0.18 + math.cos(a) * 0.14), "TempleTeal" if k % 2 else "TempleRed", scale=(0.6, 0.4, 1), seg=10, rings=6)
    sphere(0.1, (0, 0.09, rz + 0.34), "TempleCream", seg=12, rings=8)
    cone(0.1, 0.28, (0, 0.12, rz + 0.5), "LanternRed", verts=10)
    # two little dragons facing the pearl: S-curved teal bodies, heads, cream horns and clouds
    for sx in (-1, 1):
        body = [(sx * (0.95 - k * 0.11), 0.15, rz + 0.2 + math.sin(k * 1.3) * 0.09) for k in range(6)]
        _tube(body, 0.06, "TempleTeal")
        hx = sx * 0.36
        sphere(0.1, (hx, 0.13, rz + 0.33), "TempleTeal", scale=(1.3, 0.9, 0.9), seg=12, rings=8)
        box((0.1, 0.08, 0.06), (hx - sx * 0.12, 0.11, rz + 0.31), "TempleCream", bevel=0.02)   # snout
        for dy in (-0.03, 0.06):
            cyl(0.015, 0.14, (hx + sx * 0.05, 0.13 + dy, rz + 0.44), "TempleCream", verts=6, rot=(0, sx * 0.5, 0))
        for k in range(3):                                                         # mane spikes
            cone(0.03, 0.1, (sx * (0.6 + k * 0.12), 0.15, rz + 0.33 + math.sin(k) * 0.05), "TempleRed", verts=5)
        sphere(0.09, (sx * 0.75, 0.15, rz + 0.12), "TempleCream", scale=(1.6, 0.8, 0.7), seg=10, rings=6)  # cloud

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
    """Elevated-guideway pier: footing, rounded column with recessed panels, hammerhead cap, bearings.
    The guideway runs along X; the cap spreads along Y under it. Girder underside sits at z = 1.95."""
    box((1.1, 1.1, 0.14), (0, 0, 0.07), "PillarBase", bevel=0.03)                   # footing
    box((0.9, 0.9, 0.08), (0, 0, 0.18), "PillarCream", bevel=0.02)
    box((0.56, 0.48, 1.45), (0, 0, 0.22 + 0.72), "PillarCream", bevel=0.12)          # column
    for sy in (-1, 1):                                                               # recessed panel lines
        box((0.3, 0.02, 1.1), (0, sy * 0.245, 0.9), "PillarShade")
    box((0.6, 0.52, 0.06), (0, 0, 0.42), "PillarShade", bevel=0.01)                  # band
    cap = prism([(-0.3, 0), (0.3, 0), (0.78, 0.26), (0.78, 0.33), (-0.78, 0.33), (-0.78, 0.26)], 0.5, (0, 0, 1.6), "PillarCream")
    cap.rotation_euler = (0, 0, math.pi / 2)                                         # spread along Y
    for sy in (-0.45, 0.45):                                                         # bearing pads
        box((0.3, 0.22, 0.05), (0, sy, 1.955), "PillarBase")


PAL.update({k: _lin(v) for k, v in {
    "PillarShade": "#cfc6b4", "GirderShade": "#d6cebd", "Rail": "#7d7f86", "Parapet": "#efe9dc",
    "StationRoof": "#f4f6f8", "StationGlass": "#a9d6ea", "StationFrame": "#5d6570",
}.items()})


@asset
def mrt_span():
    """One 6-unit length of guideway between two piers (long axis X): box girder, deck, parapets with a
    blue band, guide rails, a lamp. Deck top at z = 2.5 where the train rides."""
    L = 6.0
    g = prism([(-0.7, 0), (0.7, 0), (0.42, -0.42), (-0.42, -0.42)], L, (0, 0, 2.38), "GirderShade")
    g.rotation_euler = (0, 0, math.pi / 2)                                           # outline in YZ, run along X
    box((L, 1.7, 0.13), (0, 0, 2.435), "PillarCream")                                # deck slab
    box((L, 1.78, 0.04), (0, 0, 2.37), "PillarShade")                                # drip edge
    for sy in (-1, 1):
        box((L, 0.1, 0.32), (0, sy * 0.82, 2.66), "Parapet")                          # parapet walls
        box((L, 0.115, 0.05), (0, sy * 0.82, 2.62), "TrainBlue")                      # blue band
        box((L, 0.14, 0.03), (0, sy * 0.82, 2.83), "PillarShade")                     # coping
        box((L, 0.08, 0.05), (0, sy * 0.38, 2.525), "Rail")                           # guide rails
        box((L, 0.18, 0.02), (0, sy * 0.38, 2.505), "PillarShade")                    # running pads
    box((L, 0.25, 0.06), (0, 0.62, 2.53), "PillarShade")                             # cable trough
    for x in (-L / 2 + 0.05, L / 2 - 0.05):                                          # expansion joints
        box((0.03, 1.7, 0.135), (x, 0, 2.436), "PillarBase")
    cyl(0.025, 0.7, (0, 0.88, 3.15), "StationFrame", verts=8)                        # lamp post
    box((0.08, 0.3, 0.04), (0, 0.76, 3.5), "StationFrame")
    sphere(0.045, (0, 0.64, 3.47), "Bulb", seg=8, rings=5)


@asset
def mrt_station():
    """Elevated station over one span: side platforms, glass walls, a curved white roof, an ASTRA sign,
    and a stair down to the street on the park side (-Y)."""
    L = 5.6
    for sy in (-1, 1):
        box((L, 0.7, 0.16), (0, sy * 1.23, 2.42), "PillarCream")                     # platforms
        box((L, 0.06, 0.02), (0, sy * 0.9, 2.51), "PetalYellow")                      # safety line
        for k in range(7):                                                            # roof columns
            x = -L / 2 + 0.2 + k * (L - 0.4) / 6
            cyl(0.035, 1.25, (x, sy * 1.52, 3.12), "StationFrame", verts=8)
        box((L, 0.03, 0.9), (0, sy * 1.56, 3.0), "StationGlass")                      # glass wall
        box((L, 0.05, 0.05), (0, sy * 1.56, 3.47), "StationFrame")
        box((L, 0.05, 0.05), (0, sy * 1.56, 2.55), "StationFrame")
        box((0.4, 0.12, 0.25), (-1.5, sy * 1.25, 2.95), "StationFrame")               # hanging info screens
        box((0.36, 0.13, 0.2), (-1.5, sy * 1.25, 2.95), "GoNavy")
        for x in (-0.6, 0.9):                                                        # benches
            box((0.5, 0.16, 0.04), (x, sy * 1.42, 2.72), "Wood", bevel=0.01)
    # curved roof: a flattened half cylinder along X with an overhang, plus a ridge skylight
    roof = cyl(1.0, L + 0.5, (0, 0, 3.7), "StationRoof", verts=24, rot=(0, math.pi / 2, 0))
    roof.scale = (0.42, 1.85, 1)
    box((L + 0.5, 3.7, 0.04), (0, 0, 3.7), "StationFrame")
    box((L + 0.4, 0.4, 0.03), (0, 0, 4.12), "StationGlass")
    # sign on the park side
    box((1.6, 0.06, 0.34), (0, -1.9, 3.82), "TrainBlue", bevel=0.03)
    text_mesh("ASTRA", 0.2, 0.01, (0, -1.94, 3.82), "Mark")
    sphere(0.1, (-0.95, -1.9, 3.82), "PetalYellow", seg=10, rings=6)
    # stair and escalator down the park side, running along X
    import mathutils
    n = len(_built)
    steps = 12
    for k in range(steps):
        box((0.22, 0.6, 2.4 / steps), (k * 0.22, 0, 2.4 - (k + 0.5) * 2.4 / steps), "PillarCream")
    box((steps * 0.22, 0.04, 0.12), (steps * 0.11 - 0.11, -0.3, 1.25), "StationFrame", rot=(0, math.atan2(2.4, steps * 0.22), 0))
    box((steps * 0.22, 0.04, 0.12), (steps * 0.11 - 0.11, 0.3, 1.25), "StationFrame", rot=(0, math.atan2(2.4, steps * 0.22), 0))
    bpy.context.view_layer.update()
    M = mathutils.Matrix.Translation((-0.8, -1.95, 0))
    for o in _built[n:]:
        o.matrix_world = M @ o.matrix_world
    box((0.9, 0.7, 0.16), (-1.2, -1.95, 2.42), "PillarCream")                        # landing to the platform
    cyl(0.04, 2.4, (-1.2, -2.2, 1.2), "StationFrame", verts=8)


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
    sphere(0.15, (0, 0.18, 0.70), "Jeans", scale=(1, 0.94, 0.68))
    sphere(0.193, (0, 0.10, 0.89), shirt, scale=(1, 0.89, 1.05))
    # Match the pedestrians' head size after their different scene scales.
    start = len(_built)
    _villager_head(hair=False)
    for part in _built[start:]:
        part.location *= 0.76
        part.location.y += 0.04
        part.location.z += 0.63
        part.scale *= 0.76
    sphere(0.292, (0, 0.066, 1.35), helmet, scale=(1, 1, 0.90), seg=24, rings=16)
    sphere(0.22, (0, -0.128, 1.40), helmet, scale=(1, 0.85, 0.13))
    for sx in (-1, 1):
        _limb((sx * 0.157, 0.04, 0.97), (sx * 0.20, -0.18, 0.85), 0.056, shirt)
        _limb((sx * 0.20, -0.18, 0.85), (sx * 0.20, -0.42, 0.80), 0.035, "Skin")
        sphere(0.045, (sx * 0.20, -0.42, 0.80), "Skin", seg=12, rings=8)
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


PAL.update({
    "VanWhite": _lin("#f7f5f0"), "PoliceBlue": _lin("#2f5fb8"), "AmbuRed": _lin("#e2483d"),
    "SirenRed": _lin("#ff3b30"), "SirenBlue": _lin("#2f7bff"),
})


def _van(stripe, label, siren=("SirenRed", "SirenBlue"), cross=False):
    """Boxy emergency van, big enough to swallow a villager whole. Long axis Y, front at -Y."""
    box((0.95, 1.9, 0.9), (0, 0, 0.6), "VanWhite", bevel=0.14)                       # body 0.15..1.05
    box((0.82, 0.04, 0.34), (0, -0.95, 0.8), "CarGlass", bevel=0.02, rot=(-0.25, 0, 0))  # windscreen
    for sx in (-1, 1):
        box((0.03, 0.42, 0.28), (sx * 0.475, -0.6, 0.82), "CarGlass", bevel=0.01)   # cab windows
        box((0.03, 1.66, 0.13), (sx * 0.48, 0.08, 0.56), stripe)                     # livery stripe
        for y in (-0.6, 0.6):
            cyl(0.2, 0.14, (sx * 0.46, y, 0.2), "Tyre", verts=16, rot=(0, math.pi / 2, 0), smooth=True)
            cyl(0.09, 0.15, (sx * 0.46, y, 0.2), "ScootCream", verts=10, rot=(0, math.pi / 2, 0), smooth=True)
        box((0.16, 0.04, 0.09), (sx * 0.3, -0.96, 0.4), "Headlight", bevel=0.015)
        box((0.12, 0.04, 0.09), (sx * 0.34, 0.96, 0.45), "TailLight", bevel=0.015)
        # side lettering, readable from either side
        text_mesh(label, 0.12, 0.006, (sx * 0.49, -0.05, 0.8), "CarDark", rot=(math.pi / 2, 0, sx * math.pi / 2))
        if cross:
            box((0.03, 0.24, 0.08), (sx * 0.49, 0.66, 0.84), "AmbuRed")
            box((0.03, 0.08, 0.24), (sx * 0.49, 0.66, 0.84), "AmbuRed")
    for y in (-0.97, 0.97):
        box((0.9, 0.08, 0.1), (0, y, 0.22), "CarDark", bevel=0.03)                   # bumpers
    box((0.94, 0.06, 0.12), (0, -0.97, 0.56), stripe)                                # front band
    # light bar
    box((0.62, 0.22, 0.06), (0, -0.5, 1.08), "CarDark", bevel=0.02)
    for x, m in zip((-0.17, 0.17), siren):
        box((0.26, 0.18, 0.1), (x, -0.5, 1.15), m, bevel=0.03)


@asset
def police_car():
    _van("PoliceBlue", "POLICE")


@asset
def ambulance():
    _van("AmbuRed", "AMBULANCE", siren=("SirenRed", "SirenRed"), cross=True)


PAL.update({
    "PlaneRed": _lin("#e8574a"), "PlaneCream": _lin("#fbf1dc"), "PlaneTrim": _lin("#2f5fb8"),
})


@asset
def toy_plane():
    """Chubby open-cockpit plane for the fly-by easter egg. Nose at -Y; the cockpit opening sits at the
    origin, so a villager placed at (0, 0, 0) hides its body in the fuselage and only the head pokes out."""
    sphere(0.6, (0, 0.3, 0.08), "PlaneRed", scale=(1, 2.5, 0.92), seg=24, rings=14)          # fuselage
    torus(0.4, 0.07, (0, 0, 0.6), "PlaneCream", seg=(24, 8))                                   # cockpit rim
    cyl(0.39, 0.04, (0, 0, 0.6), "CarDark", verts=24)                                          # cockpit opening
    box((0.5, 0.04, 0.2), (0, -0.48, 0.72), "CarGlass", bevel=0.02, rot=(-0.45, 0, 0))         # windscreen
    sphere(0.6, (0, -0.62, 0.08), "PlaneCream", scale=(0.62, 0.3, 0.55), seg=20, rings=10)   # nose band
    cone(0.2, 0.32, (0, -1.3, 0.08), "PlaneTrim", verts=16, rot=(math.pi / 2, 0, 0))           # spinner
    box((0.12, 0.04, 1.3), (0, -1.36, 0.08), "CarDark", bevel=0.04, name="Propeller")
    box((3.4, 0.62, 0.1), (0, -0.1, -0.12), "PlaneCream", bevel=0.05)                          # wing
    for sx in (-1, 1):
        box((0.36, 0.64, 0.12), (sx * 1.56, -0.1, -0.12), "PlaneTrim", bevel=0.05)             # wing tips
        box((0.06, 0.06, 0.34), (sx * 0.32, -0.2, -0.46), "CarDark")                           # gear legs
        cyl(0.13, 0.1, (sx * 0.32, -0.2, -0.62), "Tyre", verts=14, rot=(0, math.pi / 2, 0), smooth=True)
    box((1.3, 0.4, 0.08), (0, 1.62, 0.22), "PlaneCream", bevel=0.04)                           # tailplane
    # fin: outline in XZ, turned so it stands in the YZ plane, swept back
    prism([(0, 0.1), (0.55, 0.1), (0.55, 0.78), (0.3, 0.78)], 0.08, (0, 1.3, 0.1), "PlaneTrim",
          rot=(0, 0, math.pi / 2))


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


PAL.update({"GzPillar": _lin("#c8553d"), "GzWood": _lin("#a8744a"), "GzRoof": _lin("#4f8f7e"), "GzRoofLight": _lin("#6fae9a"),
            "GzGold": _lin("#f2c14e"), "GzLantern": _lin("#e8503a")})


@asset
def gazebo():
    """Hexagonal pavilion: stepped stone base, red pillars with brackets, wooden railings and benches
    (open at the front, -Y), a two-tier teal roof with upturned eaves, a gold finial and hanging lanterns."""
    R = 0.85
    ang = [k * math.pi / 3 for k in range(6)]
    cyl(1.05, 0.1, (0, 0, 0.05), "Stone", verts=6, rot=(0, 0, math.pi / 6))
    cyl(0.98, 0.08, (0, 0, 0.14), "StoneLight" if "StoneLight" in PAL else "Stone", verts=6, rot=(0, 0, math.pi / 6))
    cyl(1.0, 0.025, (0, 0, 0.19), "GzWood", verts=6, rot=(0, 0, math.pi / 6))                               # deck
    for k in range(2):                                                              # front steps
        box((0.62, 0.16, 0.08), (0, -0.98 - k * 0.14, 0.14 - k * 0.07), "Stone", bevel=0.015)
    for a in ang:
        x, y = math.cos(a) * R, math.sin(a) * R
        cyl(0.075, 0.1, (x, y, 0.25), "Stone", verts=8)                            # plinth
        cyl(0.05, 1.0, (x, y, 0.78), "GzPillar", verts=10, smooth=True)
        cyl(0.065, 0.04, (x, y, 1.27), "GzGold", verts=10)                        # capital ring
    for i in range(6):
        a0, a1 = ang[i], ang[(i + 1) % 6]
        x0, y0, x1, y1 = math.cos(a0) * R, math.sin(a0) * R, math.cos(a1) * R, math.sin(a1) * R
        mx, my, rot = (x0 + x1) / 2, (y0 + y1) / 2, math.atan2(y1 - y0, x1 - x0)
        box((R, 0.06, 0.06), (mx, my, 1.25), "GzWood", rot=(0, 0, rot))             # top beam
        box((R * 0.8, 0.03, 0.1), (mx, my, 1.13), "GzPillar", rot=(0, 0, rot))      # fretwork frieze
        for t in (0.15, 0.85):                                                      # corner brackets
            bx, by = x0 + (x1 - x0) * t, y0 + (y1 - y0) * t
            box((0.12, 0.03, 0.04), (bx, by, 1.05), "GzGold", rot=(0, math.radians(35 if t < 0.5 else -35), rot))
        if math.sin((a0 + a1) / 2 if i != 5 else -0.5) < -0.8:                      # front side stays open
            continue
        box((R, 0.05, 0.04), (mx, my, 0.55), "GzWood", rot=(0, 0, rot))             # railing top
        box((R, 0.04, 0.03), (mx, my, 0.27), "GzWood", rot=(0, 0, rot))
        for k in range(1, 6):
            t = k / 6
            cyl(0.012, 0.28, (x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, 0.41), "GzWood", verts=6, rot=(0, 0, math.pi / 6))
        ix, iy = mx * 0.82, my * 0.82                                               # bench inside
        box((R * 0.7, 0.16, 0.04), (ix, iy, 0.36), "GzWood", bevel=0.01, rot=(0, 0, rot))
    # lower roof: wide hexagonal skirt with upturned corners
    cyl(1.28, 0.32, (0, 0, 1.45), "GzRoof", verts=6, r2=0.72, rot=(0, 0, math.pi / 6))
    cyl(1.3, 0.05, (0, 0, 1.3), "GzRoofLight", verts=6, rot=(0, 0, math.pi / 6))
    for a in ang:
        x, y = math.cos(a) * 1.3, math.sin(a) * 1.3
        cone(0.05, 0.16, (x, y, 1.37), "GzRoofLight", verts=6)                    # upturned eave tip
        sphere(0.035, (x, y, 1.47), "GzGold", seg=8, rings=5)
    # upper tier
    cyl(0.74, 0.12, (0, 0, 1.66), "GzPillar", verts=6, rot=(0, 0, math.pi / 6))
    cyl(0.85, 0.36, (0, 0, 1.9), "GzRoof", verts=6, r2=0.06, rot=(0, 0, math.pi / 6))
    cyl(0.87, 0.04, (0, 0, 1.73), "GzRoofLight", verts=6, rot=(0, 0, math.pi / 6))
    for a in ang:
        x, y = math.cos(a) * 0.87, math.sin(a) * 0.87
        cone(0.04, 0.12, (x, y, 1.78), "GzRoofLight", verts=6)
        sphere(0.025, (x, y, 1.85), "GzGold", seg=8, rings=5)
    sphere(0.07, (0, 0, 2.12), "GzGold", seg=12, rings=8)
    cone(0.04, 0.2, (0, 0, 2.27), "GzGold", verts=8)
    # red lanterns hanging from the front eaves
    for a in (ang[4], ang[5]):
        x, y = math.cos(a) * R, math.sin(a) * R
        cyl(0.006, 0.12, (x, y - 0.02, 1.02), "Lamp", verts=4)
        sphere(0.065, (x, y - 0.02, 0.92), "GzLantern", scale=(1, 1, 1.2), seg=10, rings=7)
        cyl(0.04, 0.02, (x, y - 0.02, 0.99), "GzGold", verts=8)
        cyl(0.04, 0.02, (x, y - 0.02, 0.84), "GzGold", verts=8)
    # a round stone table in the middle
    cyl(0.07, 0.3, (0, 0, 0.35), "Stone", verts=10)
    cyl(0.26, 0.05, (0, 0, 0.52), "StoneLight" if "StoneLight" in PAL else "Stone", verts=16, smooth=True)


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
    box((0.9, 3.8, 1.10), (0, 0, 0.71), "BusOrange", bevel=0.18)
    box((0.92, 3.70, 0.43), (0, 0, 0.96), "BusCream", bevel=0.05)
    for k in range(7):
        y = -1.56 + k * 0.52
        for sx in (-1, 1):
            box((0.02, 0.43, 0.31), (sx * 0.47, y, 0.96), "TrainWin")
    box((0.7, 0.04, 0.34), (0, -1.91, 0.96), "TrainWin", bevel=0.02)
    for sx in (-0.3, 0.3):
        box((0.12, 0.04, 0.06), (sx, -1.92, 0.4), "Headlight")
    for y in (-1.26, 1.26):
        for sx in (-1, 1):
            cyl(0.16, 0.1, (sx * 0.43, y, 0.17), "Tyre", verts=12, rot=(0, math.pi / 2, 0), smooth=True)


# ---------------------------------------------------------------- build + export

# ---------------------------------------------------------------- jail & hospital compounds, their yard furniture, pond life
PAL.update({k: _lin(v) for k, v in {
    "JailWall": "#a9afbb", "JailDark": "#6c7380", "JailTrim": "#d7dbe2", "JailRoof": "#4f5663", "Steel": "#3f444d",
    "PoliceBlue": "#2f5fd0", "Siren": "#ff4a4a", "Wire": "#8d939c", "CellFloor": "#c9ccd2", "Blanket": "#e9a25a",
    "HospWall": "#fbfdff", "HospMint": "#7fd3c0", "HospGlass": "#9fdcf5", "HospTrim": "#e4eef3", "Pad": "#5d6570",
    "PadMark": "#fff4c2", "Sheet": "#ffffff", "BedMint": "#9fe0cf", "BedFrame": "#c8d3db", "IV": "#e6f6ff",
    "Ambulance": "#ffffff", "AmbStripe": "#e5484d", "Planter": "#c9b79c",
    "LilyPad": "#5fae5a", "LilyLight": "#7cc66f", "Lotus": "#ffb3c8", "Duck": "#fff6e0", "Beak": "#ffb02e", "DeckWood": "#b98a5e", "FountainStone": "#e6ded0", "Spray": "#d8f4ff",
}.items()})


def _barred_window(w=0.16, h=0.18, bars=3):
    box((w, 0.02, h), (0, -0.006, 0), "JailDark")
    box((w + 0.05, 0.04, 0.03), (0, -0.02, -h / 2 - 0.015), "JailTrim")
    for k in range(bars):
        x = -w / 2 + w * (k + 1) / (bars + 1)
        cyl(0.009, h, (x, -0.02, 0), "Steel", verts=6)


def _tower(x, y, h):
    """Guard tower: stone shaft, look-out cabin with windows, hipped roof, searchlight."""
    cyl(0.17, h, (x, y, h / 2), "JailWall", verts=8)
    for z in (h * 0.33, h * 0.66):
        cyl(0.18, 0.03, (x, y, z), "JailTrim", verts=8)
    box((0.48, 0.48, 0.05), (x, y, h + 0.02), "JailTrim", bevel=0.01)
    box((0.4, 0.4, 0.24), (x, y, h + 0.16), "JailWall", bevel=0.015)
    for k in range(4):
        a = k * math.pi / 2
        _place(lambda: box((0.26, 0.02, 0.11), (0, -0.006, 0), "HospGlass"), (x + math.sin(a) * 0.2, y - math.cos(a) * 0.2, h + 0.18), a)
    for dx in (-0.22, 0.22):                                                       # railing posts
        for dy in (-0.22, 0.22):
            cyl(0.012, 0.12, (x + dx, y + dy, h + 0.1), "Steel", verts=6)
    cyl(0.36, 0.2, (x, y, h + 0.38), "JailRoof", verts=4, r2=0.04, rot=(0, 0, math.pi / 4))
    cyl(0.05, 0.06, (x, y - 0.12, h + 0.52), "Steel", verts=10, rot=(math.radians(70), 0, 0))
    sphere(0.035, (x, y - 0.16, h + 0.51), "Bulb", seg=8, rings=5)


def _wire_wall(p0, p1, h=0.3):
    """Low perimeter wall with a coil of razor wire on top."""
    (x0, y0), (x1, y1) = p0, p1
    L = math.hypot(x1 - x0, y1 - y0)
    a = math.atan2(y1 - y0, x1 - x0)
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    box((L, 0.08, h), (cx, cy, h / 2), "JailWall", rot=(0, 0, a))
    box((L + 0.02, 0.1, 0.03), (cx, cy, h), "JailTrim", rot=(0, 0, a))
    n = max(2, int(L / 0.15))
    for k in range(n):
        t = (k + 0.5) / n
        torus(0.045, 0.006, (x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, h + 0.05), "Wire", rot=(0, math.pi / 2, a), seg=(10, 3))


@asset
def jail():
    """Grey cell block with guard towers, wire-topped walls and a police light; front (-Y) faces the yard."""
    box((2.4, 1.5, 0.05), (0, 0, 0.025), "Stone", bevel=0.01)                      # compound slab
    w, d, h = 1.3, 0.8, 0.9
    y0 = 0.15
    box((w, d, h), (0, y0, 0.05 + h / 2), "JailWall", bevel=0.02)
    for z in (0.05 + h * 0.5, 0.05 + h):                                           # floor bands / parapet
        box((w + 0.04, d + 0.04, 0.05), (0, y0, z), "JailTrim")
    box((w - 0.1, d - 0.1, 0.04), (0, y0, 0.05 + h + 0.03), "JailRoof")
    fy = y0 - d / 2
    for row, z in enumerate((0.3, 0.75)):
        for x in (-0.48, -0.26, 0.26, 0.48) if row == 0 else (-0.48, -0.26, 0, 0.26, 0.48):
            _place(_barred_window, (x, fy, z))
    for sx in (-1, 1):                                                             # side windows
        for yy in (y0 - 0.2, y0 + 0.2):
            for z in (0.3, 0.75):
                _place(lambda: _barred_window(0.12, 0.16, 2), (sx * w / 2, yy, z), -sx * math.pi / 2)
    # gatehouse: steel door, lintel, sign, lamps
    box((0.44, 0.16, 0.52), (0, fy - 0.06, 0.31), "JailWall", bevel=0.015)
    box((0.26, 0.03, 0.34), (0, fy - 0.15, 0.22), "Steel", bevel=0.01)
    for k in range(4):
        cyl(0.008, 0.32, (-0.09 + k * 0.06, fy - 0.17, 0.22), "JailTrim", verts=6)
    box((0.5, 0.05, 0.12), (0, fy - 0.16, 0.5), "PoliceBlue", bevel=0.015)
    text_mesh("JAIL", 0.085, 0.006, (0, fy - 0.19, 0.5), "Mark")
    for x in (-0.25, 0.25):
        cyl(0.025, 0.06, (x, fy - 0.17, 0.42), "Lamp", verts=8)
        sphere(0.03, (x, fy - 0.17, 0.39), "Bulb", seg=8, rings=5)
    # rooftop: police light bar, AC boxes, antenna
    box((0.3, 0.1, 0.05), (0, y0 - 0.1, 0.05 + h + 0.08), "Steel", bevel=0.01)
    sphere(0.045, (-0.08, y0 - 0.1, 0.05 + h + 0.13), "Siren", seg=10, rings=6)
    sphere(0.045, (0.08, y0 - 0.1, 0.05 + h + 0.13), "PoliceBlue", seg=10, rings=6)
    for x in (-0.4, 0.38):
        box((0.18, 0.16, 0.1), (x, y0 + 0.15, 0.05 + h + 0.1), "JailTrim", bevel=0.015)
        cyl(0.05, 0.02, (x, y0 + 0.15, 0.05 + h + 0.16), "Steel", verts=12)
    cyl(0.008, 0.4, (0.5, y0 - 0.25, 0.05 + h + 0.25), "Steel", verts=6)
    # guard towers at the back corners, wired walls round the sides and back
    for sx in (-1, 1):
        _tower(sx * 1.0, 0.5, 1.15)
    _wire_wall((-1.15, 0.7), (1.15, 0.7))
    for sx in (-1, 1):
        _wire_wall((sx * 1.15, 0.7), (sx * 1.15, -0.65))
    # flag pole and a police car out front
    cyl(0.012, 1.0, (0.85, -0.5, 0.55), "Steel", verts=6)
    prism([(0, 0), (0.26, 0.08), (0, 0.16)], 0.015, (0.86, -0.5, 0.86), "PoliceBlue")
    sphere(0.02, (0.85, -0.5, 1.06), "Gold", seg=8, rings=5)
    n = len(_built)
    _car("CarWhite")
    box((0.62, 0.5, 0.08), (0, 0.0, 0.42), "PoliceBlue")                          # blue door band
    box((0.3, 0.1, 0.06), (0, 0.1, 0.78), "Steel", bevel=0.02)
    sphere(0.04, (-0.08, 0.1, 0.82), "Siren", seg=8, rings=5)
    sphere(0.04, (0.08, 0.1, 0.82), "PoliceBlue", seg=8, rings=5)
    import mathutils
    bpy.context.view_layer.update()
    M = mathutils.Matrix.Translation((-0.82, -0.35, 0.05)) @ mathutils.Matrix.Rotation(math.radians(80), 4, "Z") @ mathutils.Matrix.Scale(0.42, 4)
    for o in _built[n:]:
        o.matrix_world = M @ o.matrix_world


@asset
def hospital():
    """White hospital: main block with mint bands and a window grid, lower wing, glass entrance with a
    canopy, rooftop red-cross sign and helipad, an ambulance at the door."""
    box((2.4, 1.5, 0.05), (0, 0, 0.025), "Stone", bevel=0.01)
    w, d, h = 1.2, 0.8, 1.15
    x0, y0 = -0.25, 0.25
    box((w, d, h), (x0, y0, 0.05 + h / 2), "HospWall", bevel=0.02)
    for z in (0.05 + 0.38, 0.05 + 0.76):
        box((w + 0.03, d + 0.03, 0.035), (x0, y0, z), "HospMint")
    box((w + 0.05, d + 0.05, 0.05), (x0, y0, 0.05 + h), "HospTrim")
    fy = y0 - d / 2
    for z in (0.6, 0.97):                                                          # window grid, upper floors
        for k in range(5):
            x = x0 - 0.44 + k * 0.22
            _place(lambda: (box((0.15, 0.02, 0.2), (0, -0.006, 0), "HospGlass"),
                            box((0.17, 0.035, 0.025), (0, -0.015, -0.11), "HospTrim")), (x, fy, z))
    for sx in (-1, 1):
        for k in range(3):
            for z in (0.6, 0.97):
                _place(lambda: box((0.14, 0.02, 0.2), (0, -0.006, 0), "HospGlass"), (x0 + sx * w / 2, y0 - 0.25 + k * 0.25, z), -sx * math.pi / 2)
    # ground floor: glass front, entrance canopy on pillars, sliding doors
    box((w - 0.1, 0.02, 0.26), (x0, fy - 0.006, 0.2), "HospGlass")
    for k in range(6):
        box((0.02, 0.03, 0.27), (x0 - (w - 0.1) / 2 + k * (w - 0.1) / 5, fy - 0.012, 0.2), "HospTrim")
    box((0.6, 0.36, 0.04), (x0, fy - 0.17, 0.4), "HospMint", bevel=0.01)
    for x in (x0 - 0.26, x0 + 0.26):
        cyl(0.02, 0.36, (x, fy - 0.32, 0.22), "HospTrim", verts=8)
    box((0.3, 0.02, 0.3), (x0, fy - 0.02, 0.2), "IV")
    box((0.01, 0.025, 0.3), (x0, fy - 0.03, 0.2), "HospTrim")
    box((0.32, 0.04, 0.09), (x0, fy - 0.36, 0.48), "HospWall", bevel=0.01)       # sign on the canopy
    box((0.06, 0.02, 0.02), (x0 - 0.1, fy - 0.385, 0.48), "Cross")
    box((0.02, 0.02, 0.06), (x0 - 0.1, fy - 0.385, 0.48), "Cross")
    text_mesh("ER", 0.06, 0.005, (x0 + 0.05, fy - 0.385, 0.48), "Cross")
    # rooftop: big red-cross sign + helipad
    ry = y0 + 0.05
    box((0.06, 0.06, 0.18), (x0 - 0.35, ry, 0.05 + h + 0.1), "Steel")
    box((0.34, 0.06, 0.34), (x0 - 0.35, ry, 0.05 + h + 0.36), "HospWall", bevel=0.02)
    for yy in (ry - 0.035, ry + 0.035):
        box((0.24, 0.02, 0.08), (x0 - 0.35, yy, 0.05 + h + 0.36), "Cross")
        box((0.08, 0.02, 0.24), (x0 - 0.35, yy, 0.05 + h + 0.36), "Cross")
    cyl(0.27, 0.03, (x0 + 0.22, y0 + 0.05, 0.05 + h + 0.04), "Pad", verts=24)
    torus(0.23, 0.012, (x0 + 0.22, y0 + 0.05, 0.05 + h + 0.06), "PadMark")
    text_mesh("H", 0.22, 0.008, (x0 + 0.22, y0 + 0.05, 0.05 + h + 0.06), "PadMark", rot=(0, 0, 0))
    # lower wing on the right
    wx, ww, wh = x0 + w / 2 + 0.3, 0.6, 0.55
    box((ww, 0.65, wh), (wx, y0 + 0.08, 0.05 + wh / 2), "HospWall", bevel=0.02)
    box((ww + 0.04, 0.69, 0.04), (wx, y0 + 0.08, 0.05 + wh), "HospMint")
    for k in range(2):
        _place(lambda: box((0.18, 0.02, 0.2), (0, -0.006, 0), "HospGlass"), (wx - 0.14 + k * 0.28, y0 + 0.08 - 0.325, 0.32))
    for x in (wx - 0.15, wx + 0.15):                                               # roof garden boxes
        box((0.2, 0.2, 0.06), (x, y0 + 0.1, 0.05 + wh + 0.05), "Planter", bevel=0.01)
        ico(0.08, (x, y0 + 0.1, 0.05 + wh + 0.11), "Leaf", sub=1, jitter=0.1)
    # planters by the door
    for x in (x0 - 0.5, x0 + 0.5):
        box((0.14, 0.14, 0.1), (x, fy - 0.1, 0.1), "Planter", bevel=0.01)
        ico(0.09, (x, fy - 0.1, 0.2), "Leaf", sub=1, jitter=0.1)
    # ambulance
    n = len(_built)
    box((0.62, 1.2, 0.5), (0, 0.12, 0.42), "Ambulance", bevel=0.08)             # box body
    box((0.58, 0.45, 0.3), (0, -0.55, 0.33), "Ambulance", bevel=0.08)            # cab
    box((0.5, 0.04, 0.18), (0, -0.74, 0.44), "CarGlass", bevel=0.02, rot=(-0.4, 0, 0))
    for sx in (-1, 1):
        box((0.02, 1.15, 0.07), (sx * 0.315, 0.1, 0.42), "AmbStripe")
        box((0.02, 0.2, 0.2), (sx * 0.305, 0.25, 0.48), "AmbStripe")
        box((0.02, 0.1, 0.1), (sx * 0.31, 0.25, 0.48), "Ambulance")
        for y in (-0.5, 0.4):
            cyl(0.13, 0.1, (sx * 0.29, y, 0.13), "Tyre", verts=14, rot=(0, math.pi / 2, 0), smooth=True)
        box((0.1, 0.04, 0.06), (sx * 0.2, -0.78, 0.26), "Headlight", bevel=0.015)
    box((0.4, 0.08, 0.06), (0, -0.25, 0.7), "Steel", bevel=0.02)
    sphere(0.045, (-0.1, -0.25, 0.75), "Siren", seg=8, rings=5)
    sphere(0.045, (0.1, -0.25, 0.75), "PoliceBlue", seg=8, rings=5)
    import mathutils
    bpy.context.view_layer.update()
    M = mathutils.Matrix.Translation((0.72, -0.42, 0.05)) @ mathutils.Matrix.Rotation(math.radians(-75), 4, "Z") @ mathutils.Matrix.Scale(0.42, 4)
    for o in _built[n:]:
        o.matrix_world = M @ o.matrix_world


@asset
def hospital_bed():
    """Ward bed for the hospital yard: head (+Y, away from the camera), mint blanket, pillow, IV stand."""
    for x in (-0.24, 0.24):
        for y in (-0.36, 0.36):
            cyl(0.012, 0.2, (x, y, 0.12), "BedFrame", verts=6)
            sphere(0.022, (x, y, 0.022), "Steel", seg=8, rings=5)
    box((0.52, 0.82, 0.05), (0, 0, 0.22), "BedFrame", bevel=0.01)
    box((0.48, 0.78, 0.08), (0, 0, 0.28), "Sheet", bevel=0.03)
    box((0.5, 0.5, 0.04), (0, -0.13, 0.33), "BedMint", bevel=0.02)                 # blanket
    box((0.52, 0.06, 0.04), (0, 0.11, 0.335), "Sheet", bevel=0.015)                # fold
    box((0.32, 0.16, 0.07), (0, 0.29, 0.35), "Sheet", bevel=0.03)                  # pillow
    box((0.52, 0.04, 0.3), (0, 0.41, 0.33), "BedFrame", bevel=0.015)               # headboard
    box((0.52, 0.04, 0.16), (0, -0.41, 0.28), "BedFrame", bevel=0.015)             # footboard
    box((0.12, 0.02, 0.08), (0, -0.43, 0.27), "IV")                                 # chart
    # IV stand
    cyl(0.008, 0.7, (0.33, 0.3, 0.37), "Steel", verts=6)
    for k in range(3):
        a = k * 2 * math.pi / 3
        cyl(0.006, 0.1, (0.33 + math.cos(a) * 0.04, 0.3 + math.sin(a) * 0.04, 0.03), "Steel", verts=6, rot=(math.sin(a) * 1.2, -math.cos(a) * 1.2, 0))
    box((0.1, 0.008, 0.008), (0.33, 0.3, 0.7), "Steel")
    box((0.06, 0.03, 0.1), (0.3, 0.3, 0.63), "IV", bevel=0.01)
    sphere(0.012, (0.3, 0.3, 0.56), "Cross", seg=6, rings=4)


@asset
def jail_cell():
    """One open-top cell: concrete floor, back and side walls, a barred front with a door, a cot."""
    W, D, H = 0.84, 0.86, 0.62
    box((W, D, 0.05), (0, 0, 0.025), "CellFloor", bevel=0.008)
    box((W, 0.06, H), (0, D / 2 - 0.03, H / 2), "JailWall", bevel=0.01)            # back wall
    _place(lambda: _barred_window(0.18, 0.12, 3), (0, D / 2 - 0.06, 0.45))
    for sx in (-1, 1):
        box((0.05, D, H), (sx * (W / 2 - 0.025), 0, H / 2), "JailWall", bevel=0.01)
        box((0.07, D + 0.02, 0.04), (sx * (W / 2 - 0.025), 0, H), "JailTrim")
    box((W, 0.07, 0.04), (0, D / 2 - 0.03, H), "JailTrim")
    # barred front: top rail, bottom rail, bars, a door frame with a lock
    fy = -D / 2 + 0.02
    box((W, 0.04, 0.04), (0, fy, H - 0.02), "Steel")
    box((W, 0.04, 0.03), (0, fy, 0.06), "Steel")
    n = 9
    for k in range(n):
        x = -W / 2 + 0.08 + k * (W - 0.16) / (n - 1)
        cyl(0.011, H - 0.06, (x, fy, H / 2 + 0.02), "Steel", verts=6)
    box((0.04, 0.05, H - 0.04), (0.1, fy, H / 2 + 0.01), "Steel")
    box((0.06, 0.05, 0.08), (0.14, fy - 0.01, 0.32), "Gold", bevel=0.01)          # padlock
    box((0.3, 0.03, 0.03), (-0.05, fy, 0.34), "Steel")
    # cot along the left wall, a tiny stool and a number plate
    box((0.24, 0.6, 0.05), (-W / 2 + 0.17, 0.08, 0.17), "Steel", bevel=0.01)
    box((0.22, 0.56, 0.05), (-W / 2 + 0.17, 0.08, 0.215), "Blanket", bevel=0.02)
    box((0.16, 0.1, 0.04), (-W / 2 + 0.17, 0.3, 0.255), "Sheet", bevel=0.015)
    for y in (-0.18, 0.34):
        box((0.03, 0.03, 0.15), (-W / 2 + 0.07, y, 0.09), "Steel")
    cyl(0.06, 0.14, (W / 2 - 0.14, 0.2, 0.09), "Wood", verts=10)
    box((0.14, 0.02, 0.07), (0, fy - 0.02, H + 0.06), "JailTrim", bevel=0.008)


@asset
def lily_pad():
    pts = [(math.cos(a) * 0.3, math.sin(a) * 0.3) for a in [math.radians(20 + k * 340 / 18) for k in range(19)]] + [(0, 0)]
    me = bpy.data.meshes.new("pad")
    verts = [(x, y, 0.015) for x, y in pts]
    me.from_pydata(verts, [], [list(range(len(pts)))])
    o = bpy.data.objects.new("pad", me)
    bpy.context.collection.objects.link(o)
    sol = o.modifiers.new("Sol", "SOLIDIFY")
    sol.thickness = 0.02
    _finish(o, "LilyPad", False, None)
    cyl(0.12, 0.012, (-0.08, 0.05, 0.03), "LilyLight", verts=12)
    for k in range(6):                                                              # lotus flower
        a = k * math.pi / 3
        sphere(0.05, (0.06 + math.cos(a) * 0.045, -0.04 + math.sin(a) * 0.045, 0.06), "Lotus", scale=(1, 0.6, 1.3), seg=8, rings=6)
    sphere(0.03, (0.06, -0.04, 0.08), "Center", seg=8, rings=5)


@asset
def duck():
    sphere(0.16, (0, 0.03, 0.12), "Duck", scale=(0.8, 1.2, 0.7))
    sphere(0.06, (0, 0.2, 0.18), "Duck", scale=(0.7, 1.3, 0.6))                    # tail, up at the back
    sphere(0.1, (0, -0.13, 0.27), "Duck")                                          # head
    box((0.07, 0.08, 0.03), (0, -0.24, 0.25), "Beak", bevel=0.012)
    for x in (-0.05, 0.05):
        sphere(0.016, (x, -0.21, 0.3), "Eye", seg=8, rings=5)
    for x in (-0.11, 0.11):
        sphere(0.07, (x, 0.04, 0.15), "Duck", scale=(0.4, 1.0, 0.6))              # wings


@asset
def fountain():
    cyl(0.5, 0.16, (0, 0, 0.08), "FountainStone", verts=16)
    cyl(0.42, 0.02, (0, 0, 0.16), "Spray", verts=16)
    cyl(0.08, 0.4, (0, 0, 0.35), "FountainStone", verts=10)
    cyl(0.26, 0.06, (0, 0, 0.55), "FountainStone", verts=14, r2=0.2)
    cyl(0.18, 0.02, (0, 0, 0.58), "Spray", verts=14)
    cyl(0.05, 0.22, (0, 0, 0.68), "FountainStone", verts=10)
    sphere(0.07, (0, 0, 0.82), "Spray", seg=10, rings=6)
    for k in range(8):                                                              # falling water
        a = k * math.pi / 4
        cyl(0.012, 0.36, (math.cos(a) * 0.23, math.sin(a) * 0.23, 0.38), "Spray", verts=5)


@asset
def pier():
    """Wooden jetty sticking into the pond along -Y, with a lantern at the end."""
    for k in range(9):
        box((0.6, 0.15, 0.04), (0, -k * 0.17, 0.2), "DeckWood", bevel=0.01)
    for sx in (-1, 1):
        box((0.04, 1.55, 0.05), (sx * 0.26, -0.68, 0.16), "Wood")
        for k in range(4):
            cyl(0.035, 0.36, (sx * 0.27, -k * 0.45, 0.06), "Wood", verts=8)
        for k in range(3):
            cyl(0.015, 0.22, (sx * 0.28, -0.2 - k * 0.55, 0.32), "Wood", verts=6)
        box((0.03, 1.2, 0.03), (sx * 0.28, -0.75, 0.43), "Wood")
    cyl(0.015, 0.45, (0.25, -1.36, 0.44), "Lamp", verts=6)
    box((0.08, 0.08, 0.1), (0.25, -1.36, 0.7), "Lamp", bevel=0.01)
    sphere(0.035, (0.25, -1.36, 0.7), "Bulb", seg=8, rings=5)
    cyl(0.06, 0.03, (0.25, -1.36, 0.76), "Lamp", verts=4, r2=0.01)



PAL.update({k: _lin(v) for k, v in {
    "BankStone": "#ece4d3", "BankShade": "#d4c9b3", "Copper": "#6fb8a0", "Bronze": "#9a6a35", "AtmBlue": "#3a6fd8",
}.items()})


@asset
def bank():
    """Neoclassical bank: podium and wide steps, six-column portico, BANK frieze, pediment with a gold
    coin emblem, copper dome, arched side windows, bronze doors, an ATM on the side."""
    box((2.9, 2.2, 0.2), (0, 0.05, 0.1), "BankShade", bevel=0.03)                    # podium
    for k in range(3):                                                               # front steps
        box((2.2 - k * 0.1, 0.18, 0.07), (0, -1.12 + k * 0.12, 0.035 + k * 0.07), "BankStone", bevel=0.01)
    box((2.5, 1.5, 1.55), (0, 0.25, 0.2 + 0.775), "BankStone", bevel=0.03)           # hall
    box((2.56, 1.56, 0.08), (0, 0.25, 0.24), "BankShade")                             # plinth course
    box((2.6, 1.6, 0.1), (0, 0.25, 1.78), "BankShade", bevel=0.02)                    # cornice
    # portico: stylobate, columns with bases and capitals
    box((2.5, 0.55, 0.06), (0, -0.78, 0.23), "BankShade", bevel=0.01)
    for k in range(6):
        x = -1.05 + k * 0.42
        cyl(0.1, 0.06, (x, -0.85, 0.29), "BankShade", verts=12)
        cyl(0.075, 1.12, (x, -0.85, 0.88), "Marble", verts=14, smooth=True)
        box((0.22, 0.22, 0.06), (x, -0.85, 1.47), "BankShade", bevel=0.01)
        for sx in (-1, 1):                                                           # little volutes
            cyl(0.03, 0.2, (x + sx * 0.1, -0.85, 1.43), "BankShade", verts=8, rot=(math.pi / 2, 0, 0))
    box((2.5, 0.6, 0.12), (0, -0.78, 1.56), "BankShade", bevel=0.01)                 # architrave
    box((2.5, 0.6, 0.2), (0, -0.78, 1.72), "BankStone", bevel=0.01)                  # frieze
    text_mesh("BANK", 0.17, 0.012, (0, -1.09, 1.72), "Gold")
    # pediment with the coin emblem
    ped = prism([(-1.32, 0), (1.32, 0), (0, 0.5)], 0.66, (0, -0.78, 1.82), "BankStone")
    prism([(-1.38, 0), (1.38, 0), (0, 0.54)], 0.6, (0, -0.76, 1.84), "BankShade")
    cyl(0.17, 0.04, (0, -1.1, 2.0), "Gold", verts=24, rot=(math.pi / 2, 0, 0), smooth=True)
    cyl(0.12, 0.05, (0, -1.11, 2.0), "Orange", verts=24, rot=(math.pi / 2, 0, 0), smooth=True)
    text_mesh("G", 0.14, 0.01, (0, -1.14, 2.0), "Gold")
    # bronze doors and tall windows behind the columns
    box((0.46, 0.04, 0.8), (0, -0.5, 0.64), "Bronze", bevel=0.01)
    box((0.02, 0.05, 0.8), (0, -0.52, 0.64), "Gold")
    box((0.56, 0.05, 0.06), (0, -0.52, 1.07), "BankShade")
    for x in (-0.75, 0.75):
        box((0.3, 0.03, 0.7), (x, -0.5, 0.75), "Glass2")
        box((0.36, 0.05, 0.06), (x, -0.52, 1.13), "BankShade")
    for sx in (-1, 1):                                                               # arched side windows
        for y in (-0.05, 0.55):
            box((0.03, 0.32, 0.75), (sx * 1.26, y, 0.9), "Glass2")
            cyl(0.16, 0.03, (sx * 1.26, y, 1.27), "Glass2", verts=16, rot=(0, math.pi / 2, 0))
            box((0.05, 0.4, 0.05), (sx * 1.27, y, 0.5), "BankShade")
    # ATM on the right wall
    box((0.08, 0.36, 0.55), (1.29, 0.95, 0.5), "AtmBlue", bevel=0.02)
    box((0.02, 0.22, 0.15), (1.34, 0.95, 0.62), "GoNavy")
    box((0.03, 0.2, 0.05), (1.34, 0.95, 0.46), "Steel")
    # roof: copper dome on a drum, gold finial and flag
    cyl(0.5, 0.25, (0, 0.4, 1.95), "BankStone", verts=20)
    cyl(0.52, 0.05, (0, 0.4, 2.08), "BankShade", verts=20)
    sphere(0.48, (0, 0.4, 2.1), "Copper", scale=(1, 1, 0.8), seg=20, rings=10)
    cyl(0.07, 0.1, (0, 0.4, 2.52), "BankStone", verts=10)
    sphere(0.06, (0, 0.4, 2.62), "Gold", seg=10, rings=6)
    for x in (-1.0, 1.0):                                                            # lamps by the steps
        cyl(0.025, 0.6, (x, -1.2, 0.3), "Lamp", verts=8)
        sphere(0.06, (x, -1.2, 0.64), "Bulb", seg=8, rings=5)
    for x in (-0.62, 0.62):                                                          # planters on the steps' ends
        box((0.2, 0.2, 0.16), (x * 1.75, -1.05, 0.28), "BankShade", bevel=0.02)
        ico(0.12, (x * 1.75, -1.05, 0.44), "Leaf", sub=1, jitter=0.1)


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    _mats.clear()


# villager limbs stay separate nodes: the main screen swings them in a procedural walk cycle
RIG_PARTS = ("FootL", "FootR", "ArmL", "ArmR", "Propeller")  # kept as separate nodes the screen animates


def _join_hands():
    """Fold each Hand* part into the Arm* of its side, so the hand swings on the arm's rig node.

    Hands are built as separate parts so personal pawns (which re-material every Arm* as a sleeve)
    leave them alone; they only become part of the arm at export.
    """
    for side in "LR":
        arm = next((o for o in _built if o.name.split(".")[0] == f"Arm{side}"), None)
        hands = [o for o in _built if o.name.split(".")[0] == f"Hand{side}"]
        if not arm or not hands:
            continue
        bpy.ops.object.select_all(action="DESELECT")
        for o in (arm, *hands):
            o.select_set(True)
        bpy.context.view_layer.objects.active = arm
        bpy.ops.object.join()
        _built[:] = [o for o in _built if o not in hands]


def merge_built(name):
    """Bake modifiers and join all parts: three.js then gets one mesh per material, not per part.

    Rig parts (RIG_PARTS) are left out of the join; later assets reuse the names, so Blender suffixes
    them (FootL.001) and three.js sees FootL001: the screen matches them by prefix.
    """
    _join_hands()
    limbs = [o for o in _built if o.name.split(".")[0] in RIG_PARTS]
    rest = [o for o in _built if o not in limbs]
    bpy.ops.object.select_all(action="DESELECT")
    for o in _built:
        o.select_set(True)
    bpy.context.view_layer.objects.active = rest[0]
    bpy.ops.object.convert(target="MESH")
    bpy.ops.object.select_all(action="DESELECT")
    for o in rest:
        o.select_set(True)
    bpy.context.view_layer.objects.active = rest[0]
    if len(rest) > 1:
        bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    o.name = name
    _built[:] = [o, *limbs]


def export(name):
    merge_built(name)
    bpy.ops.object.select_all(action="DESELECT")
    for o in _built:
        o.select_set(True)
    bpy.context.view_layer.objects.active = _built[0]
    path = os.path.join(OUT, f"{name}.glb")
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_apply=True, export_yup=True)
    return path


# ---------------------------------------------------------------- personal pawns
# One file per player: tools/blender/people/<id>.py defines build() using the helpers above
# (villager_base, sphere, cyl, box, torus, PAL, _lin ...) and is exported as villager_<id>.glb.
# exec'd in this module's namespace so every helper is in scope without an import cycle.
_HERE = os.path.dirname(os.path.abspath(sys.argv[sys.argv.index("-P") + 1] if "-P" in sys.argv else __file__))
PEOPLE_DIR = os.path.join(_HERE, "people")


def _load_people():
    if not os.path.isdir(PEOPLE_DIR):
        return
    for f in sorted(os.listdir(PEOPLE_DIR)):
        if not f.endswith(".py") or f.startswith("_"):
            continue
        path = os.path.join(PEOPLE_DIR, f)
        ns = dict(globals())
        with open(path, encoding="utf-8") as fh:
            exec(compile(fh.read(), path, "exec"), ns)
        ASSETS[f"villager_{f[:-3]}"] = ns["build"]


_load_people()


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
        print(f"[props] {name:16s} objects={len(_built):2d} ~tris={tris:5d} -> {os.path.relpath(path)}")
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
