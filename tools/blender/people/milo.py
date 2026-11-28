"""Milo's short side-parted crop and black acetate glasses."""

from math import acos, cos, exp, pi, sin, sqrt, tau

PAL["HairMilo"] = _lin("#242124")
PAL["FrameMilo"] = _lin("#181b20")
PAL["BrowMilo"] = _lin("#544442")
PAL["LipMilo"] = _lin("#996960")


def _mesh(name, vertices, faces, material):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    return _finish(obj, material, True, name)


def _crop():
    # Sweep the crown from a shallow part on the viewer's right. The hairline
    # stays high and fairly level across the front, then drops at the temples.
    count = 96
    vertices, faces = [], []
    for row, t in enumerate((0, 0, .065, .15, .25, .37, .50, .63, .75, .85, .93)):
        for i in range(count):
            meridian = tau * i / count - pi
            front = max(0, cos(meridian))
            temple = exp(-((abs(meridian) - 1.34) / .115) ** 2)
            short_side = exp(-((meridian - .68) / .25) ** 2)
            edge = .775 + .378 * front ** .78 - .068 * temple + .018 * short_side
            polar = acos((edge - .86) / .376) * (1 - t)
            angle = meridian + .84 * sin(t * pi / 2)
            # Broad, low ridges moulded into a single continuous shell.
            wave = (.5 + .5 * cos(15 * meridian + .65 * sin(3 * meridian))) ** 2
            part = exp(-((meridian - .65) / .12) ** 2)
            relief = sin(pi * (.06 + .94 * t)) * (1 - t) ** .7 * (.010 * wave - .012 * part)
            radius = .349 if row == 0 else .373 + relief
            radial = radius * sin(polar)
            vertices.append((radial * sin(angle) + .050 * t ** 2,
                             -radial * cos(angle) + .017 * t ** 2,
                             .86 + radius * cos(polar) + .023 * t))
            if row:
                a = (row - 1) * count + i
                b = (row - 1) * count + (i + 1) % count
                faces.append((a, b, b + count, a + count))
    pole = len(vertices)
    vertices.append((.050, .017, 1.256))
    for i in range(count):
        faces.append((pole - count + i, pole - count + (i + 1) % count, pole))
    _mesh("Combed crop", vertices, faces, "HairMilo")


def _stroke(name, points, radius, material):
    curve = bpy.data.curves.new(name, "CURVE")
    curve.dimensions = "3D"
    curve.bevel_depth = radius
    curve.bevel_resolution = 1
    curve.use_fill_caps = True
    spline = curve.splines.new("POLY")
    spline.points.add(len(points) - 1)
    for point, (x, y, z, weight) in zip(spline.points, points):
        point.co = (x, y, z, 1)
        point.radius = weight
    obj = bpy.data.objects.new(name, curve)
    bpy.context.collection.objects.link(obj)
    _finish(obj, material, False, name)


def _rim_depth(x):
    return -.385 + .82 * x * x


def _glasses():
    # Nested rounded rectangles give the acetate a broad upper edge and a
    # lighter lower edge. The frame wraps back a little towards each hinge.
    for side in (-1, 1):
        vertices, faces = [], []
        for inner, depth in ((False, -.011), (False, .011), (True, .011), (True, -.011)):
            half_w, half_h = (.109, .069) if inner else (.125, .083)
            corner = .025 if inner else .037
            for quadrant in range(4):
                angle = quadrant * pi / 2
                cx = (half_w - corner) * (1 if quadrant in (0, 3) else -1)
                cz = (half_h - corner) * (1 if quadrant < 2 else -1)
                for k in range(6):
                    a = angle + k * pi / 10
                    u = cx + corner * cos(a)
                    v = cz + corner * sin(a)
                    x = side * (.146 + u * (.97 + .03 * v / half_h))
                    z = .852 + v + .035 * u - (.003 if inner else 0)
                    vertices.append((x, _rim_depth(x) + depth, z))
        for ring in range(4):
            for i in range(24):
                j = (i + 1) % 24
                other = (ring + 1) % 4
                face = (ring*24+i, other*24+i, other*24+j, ring*24+j)
                faces.append(face if side == 1 else face[::-1])
        rim = _mesh("Rounded acetate rim", vertices, faces, "FrameMilo")
        bevel = rim.modifiers.new("Polished edges", "BEVEL")
        bevel.width = .0035
        bevel.segments = 2
        rim.modifiers.new("Face normals", "WEIGHTED_NORMAL")
        arm = [(.265, _rim_depth(.265), .902, 1.2), (.294, -.300, .902, 1.12),
               (.345, -.175, .892, .90), (.369, -.055, .878, .77),
               (.369, .023, .861, .74), (.36, .048, .842, .62)]
        _stroke("Spectacle arm", [(side*x, y, z, w) for x, y, z, w in arm], .012, "FrameMilo")
    bridge = [(-.028, -.384, .888, 1.1), (-.017, -.386, .897, 1),
              (0, -.387, .900, 1), (.017, -.386, .897, 1), (.028, -.384, .888, 1.1)]
    _stroke("Saddle bridge", bridge, .012, "FrameMilo")


def _face_line(name, profile, radius, material):
    points = [(x, -sqrt(.36**2 - x*x - (z - .86)**2), z, w) for x, z, w in profile]
    _stroke(name, points, radius, material)


def build():
    villager_base(hair=False, sprout=False)
    # outfit: sweatshirt
    crew_neck("StripeNavy")
    hem("StripeNavy")
    _crop()
    _glasses()
    for side in (-1, 1):
        sphere(.048, (side*.351, -.017, .837), "Skin", scale=(.58, .77, 1.1), seg=12, rings=8)
        brow = [(.058, .957, .54), (.082, .963, .86), (.127, .970, 1),
                (.159, .970, .78), (.187, .965, .50), (.205, .956, .15)]
        _face_line("Soft brow", [(side*x, z, w) for x, z, w in brow], .010, "BrowMilo")
    sphere(.034, (0, -.349, .78), "Skin", scale=(1.12, .89, .73), seg=12, rings=8)
    _face_line("Closed mouth", [(-.054, .704, .25), (-.032, .706, .76),
                                (0, .705, 1), (.032, .706, .76), (.054, .704, .25)],
               .006, "LipMilo")
