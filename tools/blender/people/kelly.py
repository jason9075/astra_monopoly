"""Kelly's long blunt fringe and oversized champagne wire frames."""
from math import cos, sin, pi, sqrt

PAL["EspressoKelly"] = _lin("#4a2f26")
PAL["CocoaKelly"] = _lin("#5c3b2d")
PAL["ChestnutKelly"] = _lin("#7a5038")
PAL["BrowKelly"] = _lin("#503931")
PAL["WireKelly"] = _lin("#dfbc8b")
PAL["RoseKelly"] = _lin("#ac626b")


def _hair():
    # A continuous crown splits at the temples into bangs and a long open curtain.
    count = 56
    temple = 7
    angles = [2 * pi * i / count for i in range(count)]
    verts = [(-0.022, 0.024, 1.276)]
    faces, colors = [], []

    def quad(indices, column):
        faces.append(indices)
        colors.append(2 if column in (9, 10, 22, 35, 44, 45) else
                      1 if cos(angles[column] * 9 - 0.4) > 0.35 else 0)

    def ripple(a):
        return 0.005 * cos(13 * a + 0.5) + 0.002 * cos(8 * a)

    prev = []
    for row in range(1, 8):
        t = row / 7
        ring = []
        for i, a in enumerate(angles):
            # Subtle irregularities soften the scissor-cut edge across the forehead.
            end_angle = 1.20 + 0.18 * (1 - cos(a)) + 0.012 * cos(17 * a)
            arc = t * end_angle
            flute = ripple(a) * sin(arc) ** 2
            ring.append(len(verts))
            verts.append(((0.382 + flute) * sin(arc) * sin(a) - 0.022 * (1 - t) ** 2,
                          0.018 - (0.397 + flute) * sin(arc) * cos(a) + 0.006 * (1 - t),
                          0.861 + 0.415 * cos(arc)))
        for i in range(count):
            j = (i + 1) % count
            if prev:
                quad((prev[i], ring[i], ring[j], prev[j]), i)
            else:
                quad((0, ring[i], ring[j]), i)
        prev = ring

    columns = range(temple, count - temple + 1)
    roots = [verts[prev[i]] for i in columns]
    last = [prev[i] for i in columns]
    for t in (0.17, 0.47, 0.83, 0.97, 1.0):
        row = []
        for i, (x, y, z) in zip(columns, roots):
            a = angles[i]
            end_z = 0.324 + 0.032 * cos(9 * a + 0.4) - 0.025 * cos(a)
            # A slight flare, with the frontmost locks falling forward onto the shoulders.
            radius = 1 + 0.095 * sin(t * pi * 0.7)
            inset = max(0, t - 0.96) * 0.54
            row.append(len(verts))
            verts.append((x * radius - inset * sin(a),
                          y * (1 - 0.20 * t) + inset * cos(a) - 0.045 * t * cos(a),
                          z + (end_z - z) * t))
        for k, i in enumerate(range(temple, count - temple)):
            quad((last[k], row[k], row[k + 1], last[k + 1]), i)
        last = row

    mesh = bpy.data.meshes.new("Blunt fringe and long lengths")
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    hair = bpy.data.objects.new(mesh.name, mesh)
    bpy.context.collection.objects.link(hair)
    _finish(hair, "EspressoKelly", True, mesh.name)
    for name in ("CocoaKelly", "ChestnutKelly"):
        mesh.materials.append(mat(name))
    for face, color in zip(mesh.polygons, colors):
        face.material_index = color
    thickness = hair.modifiers.new("Rounded undercut", "SOLIDIFY")
    thickness.thickness = 0.034
    hem = hair.modifiers.new("Soften cut edges", "BEVEL")
    hem.width = 0.008
    hem.segments = 2


def _stroke(name, points, radius, material, loop=False):
    curve = bpy.data.curves.new(name, "CURVE")
    curve.dimensions = "3D"
    curve.resolution_u = 3
    curve.bevel_depth = radius
    curve.bevel_resolution = 1
    curve.use_fill_caps = True
    spline = curve.splines.new("BEZIER")
    spline.bezier_points.add(len(points) - 1)
    for knot, point in zip(spline.bezier_points, points):
        knot.co = point[:3]
        knot.radius = point[3] if len(point) == 4 else 1
        knot.handle_left_type = knot.handle_right_type = "AUTO"
    spline.use_cyclic_u = loop
    obj = bpy.data.objects.new(name, curve)
    bpy.context.collection.objects.link(obj)
    curve.materials.append(mat(material))
    _built.append(obj)


def _glasses():
    def depth(x):
        return -0.385 + 0.84 * x * x

    # Broad, softly squared upper corners and a narrower, rounder lower rim.
    outline = [(0.027, 0.903), (0.078, 0.922), (0.215, 0.922), (0.275, 0.907),
               (0.285, 0.851), (0.266, 0.778), (0.232, 0.735), (0.152, 0.722),
               (0.079, 0.733), (0.045, 0.775), (0.025, 0.851)]
    for side in (-1, 1):
        _stroke("Lens rim", [(side*x, depth(x), z) for x, z in outline],
                0.008, "WireKelly", loop=True)
        _stroke("Temple wire", [(side*0.284, depth(0.284), 0.877),
                                (side*0.311, -0.291, 0.878),
                                (side*0.354, -0.190, 0.866),
                                (side*0.386, -0.076, 0.840)], 0.007, "WireKelly")
    _stroke("Upper bridge", [(-0.086, depth(0.086), 0.922), (0, -0.385, 0.923),
                             (0.086, depth(0.086), 0.922)], 0.0045, "WireKelly")
    _stroke("Arched nose bridge", [(-0.025, -0.385, 0.866), (0, -0.394, 0.880),
                                   (0.025, -0.385, 0.866)], 0.007, "WireKelly")


def _on_face(x, z):
    return -sqrt(0.36 ** 2 - x*x - (z - 0.86) ** 2) - 0.003


def build():
    villager_base(hair=False, sprout=False)
    # outfit: knit sweater
    crew_neck()
    hem()
    _hair()
    _glasses()
    for side in (-1, 1):
        brow = [(0.062, 0.951, 0.72), (0.100, 0.961, 1.0), (0.149, 0.965, 0.88),
                (0.185, 0.952, 0.55), (0.202, 0.943, 0.15)]
        _stroke("Soft brow", [(side*x, _on_face(x, z), z, r) for x, z, r in brow],
                0.012, "BrowKelly")
    smile = [(-0.060, 0.689, 0.22), (-0.033, 0.684, 0.82), (0, 0.682, 1),
             (0.034, 0.685, 0.82), (0.060, 0.691, 0.22)]
    _stroke("Rose smile", [(x, _on_face(x, z), z, r) for x, z, r in smile],
            0.010, "RoseKelly")
