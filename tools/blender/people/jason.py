"""Jason's swept fringe, dark spectacles and close-trimmed facial hair."""

from math import acos, cos, exp, pi, radians, sin, sqrt

PAL["HairJason"] = _lin("#232226")
PAL["FrameJason"] = _lin("#202126")
PAL["BrowJason"] = _lin("#403433")
PAL["BeardJason"] = _lin("#514240")
PAL["SmileJason"] = _lin("#794f48")
PAL["TeethJason"] = _lin("#fff1de")


def _mesh(name, vertices, faces, material):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    return _finish(obj, material, True, name)


def _hair():
    # Heights along the hairline seen from below, starting at the nape.
    # The fringe hangs lower on the viewer's left and splits above the right brow.
    edge = [(-180, .763), (-135, .786), (-106, .865), (-90, .887), (-77, .816),
            (-66, .936), (-54, .992), (-45, .973), (-32, 1.003),
            (-22, .984), (-8, 1.017), (0, .996), (15, 1.046),
            (21, 1.016), (34, 1.092), (42, 1.074), (55, 1.035),
            (67, .983), (76, .851), (88, .908), (101, .882), (115, .832),
            (137, .779), (180, .763)]
    count = 96
    vertices = [(.072, .024, 1.264)]
    faces = []
    for row in range(1, 14):
        t = min(row / 12, 1)
        for i in range(count):
            deg = i * 360 / count - 180
            for (a, za), (b, zb) in zip(edge, edge[1:]):
                if a <= deg <= b:
                    z = za + (zb - za) * (deg - a) / (b - a)
                    break
            end = radians(deg)
            polar = t * acos((z - .86) / .404)
            # Curved ridges fan out from the off-centre crown.
            angle = end + .63 * (1 - t)
            grooves = (.5 + .5 * cos(17 * end + 1.1 * sin(3 * end))) ** 2
            part = exp(-((deg - 34) / 4.5) ** 2)
            relief = sin(pi * t / 2) * (.008 * grooves - .013 * part)
            inset = .024 if row == 13 else 0
            radius = .378 + relief - inset
            vertices.append((.072 * (1 - t)**2 + radius * sin(polar) * sin(angle),
                             .024 * (1 - t)**2 - radius * sin(polar) * cos(angle),
                             .86 + (.404 + relief - inset) * cos(polar)))
            j = 1 + (row - 1) * count + i
            k = 1 + (row - 1) * count + (i + 1) % count
            faces.append((0, j, k) if row == 1 else (j-count, j, k, k-count))
    _mesh("Swept crop", vertices, faces, "HairJason")


def _wire(name, points, radius, closed=False, weights=None):
    curve = bpy.data.curves.new(name, "CURVE")
    curve.dimensions = "3D"
    curve.bevel_depth = radius
    curve.bevel_resolution = 1
    curve.use_fill_caps = True
    path = curve.splines.new("POLY")
    path.points.add(len(points) - 1)
    for i, (point, xyz) in enumerate(zip(path.points, points)):
        point.co = (*xyz, 1)
        if weights:
            point.radius = weights[i]
    path.use_cyclic_u = closed
    obj = bpy.data.objects.new(name, curve)
    bpy.context.collection.objects.link(obj)
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.convert(target="MESH")
    _finish(obj, "FrameJason", True, name)


def _spectacles():
    def depth(x):
        return -.385 + .92 * x * x

    for side in (-1, 1):
        points, weights = [], []
        for i in range(40):
            angle = 2 * pi * i / 40
            c, s = cos(angle), sin(angle)
            # Rounded rectangles with a softer, slightly narrower lower rim.
            u = math.copysign(abs(c) ** .53, c)
            v = math.copysign(abs(s) ** .56, s)
            x = side * (.144 + .124 * u * (.96 + .04 * v))
            z = .852 + .077 * v + .005 * u
            points.append((x, depth(x), z))
            weights.append(1 + .27 * v)
        _wire("Spectacle rim", points, .009, True, weights)
        _wire("Temple", [(side*x, y, z) for x, y, z in [
            (.264, depth(.264), .893), (.284, -.292, .896),
            (.337, -.187, .895), (.368, -.074, .883), (.365, .023, .855)
        ]], .009, weights=[1.35, 1.28, 1, .85, .65])
    _wire("Arched bridge", [(-.023, -.384, .876), (-.013, -.389, .884),
                           (0, -.391, .887), (.013, -.389, .884),
                           (.023, -.384, .876)], .0085)


def _face_strip(name, sections, material, lift=.002, roundness=.004):
    # A shallow relief pressed onto the round head. Sections run left to right.
    vertices, faces = [], []
    for x, bottom, top in sections:
        for j in range(5):
            t = j / 4
            z = bottom + (top - bottom) * t
            y = -sqrt(.36**2 - x*x - (z - .86)**2)
            vertices.append((x, y - lift - roundness * sin(pi*t), z))
    for i in range(len(sections) - 1):
        for j in range(4):
            n = 5*i + j
            faces.append((n, n+5, n+6, n+1))
    _mesh(name, vertices, faces, material)


def build():
    villager_base(hair=False, sprout=False)
    # outfit: V-neck sweater over a light-blue shirt
    shirt_collar()
    hem()
    _hair()
    _spectacles()
    sphere(.032, (0, -.35, .781), "Skin", scale=(1, .86, .76), seg=12, rings=8)
    for side in (-1, 1):
        brow = [(.052, .954, .967), (.088, .962, .980), (.142, .971, .988),
                (.180, .971, .984), (.212, .962, .967)]
        moustache = [(.001, .730, .735), (.021, .729, .746), (.049, .729, .746),
                     (.081, .721, .738), (.105, .710, .725), (.114, .706, .711)]
        for name, profile, material in [("Brow", brow, "BrowJason"),
                                         ("Moustache", moustache, "BeardJason")]:
            _face_strip(name, sorted((side*x, lo, hi) for x, lo, hi in profile), material)

    # A wide open laugh (as in his concept): a deep D-shaped mouth under the moustache
    # with a band of upper teeth along its top edge.
    _face_strip("Grin", [(-.088, .703, .707), (-.070, .672, .704), (-.040, .650, .700),
                         (0, .642, .698), (.040, .650, .700), (.070, .672, .704),
                         (.088, .703, .707)], "SmileJason")
    _face_strip("Smile", [(-.070, .690, .700), (-.040, .678, .696), (0, .675, .694),
                          (.040, .678, .696), (.070, .690, .700)], "TeethJason", .006)
    _face_strip("Chin beard", [(-.140, .595, .605), (-.108, .579, .607),
                               (-.073, .561, .620), (-.034, .557, .646), (0, .555, .651),
                               (.034, .557, .646), (.073, .561, .620),
                               (.108, .579, .607), (.140, .595, .605)], "BeardJason")
