"""Stella's straight, side-parted hair and gently arched brows."""

PAL["HairStella"] = _lin("#292221")
PAL["BrowStella"] = _lin("#493831")


def _hair():
    # Heights along the cut edge, measured around the head from the front.
    # The short side opens above her right brow. The fuller side sweeps across.
    hem = [
        (-180, .345), (-151, .325), (-124, .36), (-99, .335), (-80, .36),
        (-67, .39), (-59, .54), (-54, .86), (-47, .975), (-37, 1.07),
        (-23, 1.145), (-18, 1.132), (-14, 1.087), (-7, 1.025), (-3, 1.007),
        (-1, 1.055), (4, 1.019), (10, .987), (13, .978), (16, .986),
        (24, .973), (33, .964), (36, .973), (45, .948),
        (53, .906), (58, .82), (63, .49), (69, .366), (81, .33),
        (99, .355), (119, .32), (142, .35), (164, .325), (180, .345),
    ]
    angles = []
    for (a, h), (b, k) in zip(hem, hem[1:]):
        steps = math.ceil((b - a) / 5)
        for j in range(steps):
            f = j / steps
            angles.append((math.radians(a + (b - a) * f), h + (k - h) * f))

    verts = [(-.091, -.014, 1.267)]
    faces = []
    count = len(angles)
    for row in range(1, 17):
        t = min(row / 14, 1)
        for angle, bottom in angles:
            # Follow the skull to its widest point, then fall straight to the hem.
            end = math.acos(max(0, (bottom - .86) / .407))
            fall = max(0, .86 - bottom)
            travel = t * (end * .39 + fall)
            polar = min(end, travel / .39)
            drop = max(0, travel - end * .39)
            spread = math.sin(polar)
            # Shallow fluting radiates from the offset part and runs into the ends.
            grooves = .004 * math.cos(14 * angle + .35) + .002 * math.cos(23 * angle)
            radius = (.39 + grooves) * spread - .11 * drop
            sweep = angle - .72 * (1 - t) ** 1.4 * math.cos(angle)
            x = radius * math.sin(sweep) - .091 * (1 - spread)
            y = -radius * math.cos(sweep) + .035 * drop - .014 * (1 - spread)
            z = .86 + .407 * math.cos(polar) - drop
            if row > 14:
                # Turn the tips under, giving the exposed lengths a rounded inner face.
                inset = .974 if row == 15 else .85
                x, y = x * inset, y * inset
                z += -.006 if row == 15 else .022
            verts.append((x, y, z))

        start = 1 + (row - 1) * count
        for i in range(count):
            a, b = start + i, start + (i + 1) % count
            faces.append((0, a, b) if row == 1 else (a - count, a, b, b - count))

    # Close the underside against the head at the fringe and up behind the shoulders.
    inside = len(verts)
    verts.append((0, .065, .84))
    for i in range(count):
        faces.append((start + i, inside, start + (i + 1) % count))

    mesh = bpy.data.meshes.new("Stella hair")
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(mesh.name, mesh)
    bpy.context.collection.objects.link(obj)
    _finish(obj, "HairStella", True, None)


def _brow(side):
    brow = sphere(1, (0, 0, 0), "BrowStella", seg=12, rings=8)
    for v in brow.data.vertices:
        u, depth, height = v.co
        x = side * (.129 + .067 * u)
        z = .93 + .017 * (1 - u * u) - .004 * u + .012 * height * (1 - .33 * u)
        y = -math.sqrt(.36 ** 2 - x * x - (z - .86) ** 2)
        v.co = (x, y - .004 + .007 * depth * side, z)


def build():
    villager_base(hair=False, sprout=False)
    # outfit: long-sleeve top
    crew_neck("RibLight")
    _hair()
    for side in (-1, 1):
        _brow(side)
