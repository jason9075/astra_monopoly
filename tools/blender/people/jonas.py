"""Jonas's cropped brush cut and fine silver spectacles."""
from mathutils import Vector

PAL["HairJonas"] = _lin("#211e1e")
PAL["BrowJonas"] = _lin("#52433d")
PAL["WireJonas"] = _lin("#c8c3ba")
PAL["TempleJonas"] = _lin("#383433")
PAL["ShadowJonas"] = _lin("#b39983")
PAL["LipJonas"] = _lin("#a47169")


def _mesh(name, vertices, faces, material):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    return _finish(obj, material, True, name)


def _crop():
    # A high, nearly level front hairline turns down sharply at the temples.
    # Keep the lower edge tucked into the head even in profile.
    count = 68
    vertices = []
    faces = []
    rows = [0, 0] + [i / 24 for i in range(1, 24)]
    # Tip positions are staggered to give the crown its short, unparted brush.
    tips = (
        (-.255, -.065, .024), (-.198, -.112, .035), (-.132, -.146, .042),
        (-.067, -.164, .035), (.005, -.163, .041), (.078, -.151, .036),
        (.15, -.126, .036), (.224, -.085, .031), (.278, -.022, .022),
        (-.206, .008, .033), (-.145, -.017, .040), (-.082, -.044, .050),
        (-.015, -.040, .041), (.065, -.027, .037), (.14, -.015, .037),
        (.20, .012, .031), (-.136, .093, .030), (-.050, .083, .039),
        (.037, .099, .034), (.128, .090, .031),
    )
    for row, fraction in enumerate(rows):
        for i in range(count):
            a = math.tau * i / count
            front = math.cos(a)
            hairline = .825 + .265 * max(0, front) ** .62 + .031 * min(0, front)
            hairline -= .046 * math.exp(-((abs(front) - .24) / .12) ** 2)
            hairline += .002 * math.sin(17 * a)
            start = math.asin((hairline - .86) / .36)
            angle = start + fraction * (math.pi / 2 - start)
            # The crown has broad shoulders and a slightly irregular brushed surface.
            ripple = math.sin(a * 11 + fraction * 2) + .55 * math.cos(a * 17 - fraction)
            radius = (.346 if row == 0 else .372) * math.cos(angle) ** .85
            radius += .0045 * ripple * math.sin(math.pi * fraction)
            x = radius * math.sin(a)
            y = -radius * front
            z = .86 + .36 * math.sin(angle) + .046 * fraction
            # Let each ridge rise gently from the front and fall away at its tip.
            for tx, ty, lift in tips:
                dy = y - ty
                dx = x - tx - (.13 + .72 * tx) * dy
                distance = math.hypot(dx / .057, dy / (.14 if dy < 0 else .048))
                z += lift * max(0, 1 - distance) ** 1.35
            vertices.append((x, y, z))
            if row:
                j = (i + 1) % count
                last = (row - 1) * count
                faces.append((last + i, last + j, last + count + j, last + count + i))
    top = len(vertices)
    vertices.append((0, 0, sum(v[2] for v in vertices[-count:]) / count))
    for i in range(count):
        faces.append((top - count + i, top - count + (i + 1) % count, top))
    _mesh("Close crop", vertices, faces, "HairJonas")


def _stroke(name, points, material, radius, closed=False, depth=1):
    """Sweep a small rounded section along a wire or a tapered facial mark."""
    vertices, faces = [], []
    centres = [Vector(p[:3]) for p in points]
    n = len(points)
    sides = 8
    for i, centre in enumerate(centres):
        before = centres[(i - 1) % n if closed else max(0, i - 1)]
        after = centres[(i + 1) % n if closed else min(n - 1, i + 1)]
        tangent = (after - before).normalized()
        across = tangent.cross(Vector((0, 1, 0))).normalized()
        normal = tangent.cross(across)
        for k in range(sides):
            a = math.tau * k / sides
            vertices.append(centre + radius * points[i][3] * (
                across * math.cos(a) + normal * depth * math.sin(a)))
        if closed or i < n - 1:
            j = (i + 1) % n
            for k in range(sides):
                h = (k + 1) % sides
                faces.append((i * sides + k, i * sides + h, j * sides + h, j * sides + k))
    if not closed:
        faces.extend((tuple(reversed(range(sides))), tuple(range((n - 1) * sides, n * sides))))
    _mesh(name, vertices, faces, material)


def _face_mark(name, outline, material, radius):
    points = [(x, -math.sqrt(.36 ** 2 - x*x - (z - .86)**2) - .001, z, width)
              for x, z, width in outline]
    _stroke(name, points, material, radius, depth=.66)


def _glasses():
    for side in (-1, 1):
        rim = []
        for i in range(32):
            a = math.tau * i / 32
            c, s = math.cos(a), math.sin(a)
            x = .136 + .111 * math.copysign(abs(c) ** .62, c)
            z = .848 + .071 * math.copysign(abs(s) ** .72, s) + .021 * (x - .136)
            rim.append((side * x, -.382 + .78 * x*x, z, 1))
        _stroke("Silver lens rim", rim, "WireJonas", .0062, closed=True)
        _stroke("Silver hinge", [(side*.246, -.334, .855, 1),
                                 (side*.265, -.319, .858, 1),
                                 (side*.279, -.290, .858, 1)], "WireJonas", .008)
        _stroke("Dark temple", [(side*.278, -.294, .858, .82),
                                (side*.316, -.226, .862, 1),
                                (side*.354, -.121, .860, .9),
                                (side*.367, -.018, .848, .82),
                                (side*.362, .047, .814, .5)], "TempleJonas", .010)
    _stroke("Arched bridge", [(-.027, -.381, .862, 1), (-.018, -.386, .875, 1),
                              (0, -.389, .880, 1), (.018, -.386, .875, 1),
                              (.027, -.381, .862, 1)], "WireJonas", .0065)


def build():
    villager_base(hair=False, sprout=False)
    _crop()
    for side in (-1, 1):
        brow = [(.063, .944, .65), (.100, .953, 1), (.146, .956, .95),
                (.179, .951, .65), (.208, .941, .16)]
        _face_mark("Soft straight brow", [(side*x, z, w) for x, z, w in brow],
                   "BrowJonas", .013)
        _face_mark("Upper lip shadow", [(side*.010, .738, .24), (side*.034, .740, 1),
                                       (side*.061, .735, .65), (side*.076, .728, .14)],
                   "ShadowJonas", .006)
    sphere(.041, (0, -.350, .787), "Skin", scale=(1.12, .83, .79), seg=12, rings=8)
    _face_mark("Quiet mouth", [(-.057, .710, .15), (-.025, .714, .84), (0, .712, 1),
                               (.025, .714, .84), (.057, .710, .15)], "LipJonas", .006)
    _glasses()
