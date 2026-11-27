"""Lisa Su with a swept bob, wine-coloured glasses and a tailored blazer."""

from math import acos, cos, exp, pi, sin, sqrt

PAL["HairLisasu"] = _lin("#252428")
PAL["SheenLisasu"] = _lin("#464348")
PAL["FrameLisasu"] = _lin("#653b47")
PAL["BlazerLisasu"] = _lin("#292e3a")
PAL["LapelLisasu"] = _lin("#414755")
PAL["BlouseLisasu"] = _lin("#f5ede3")
PAL["SmileLisasu"] = _lin("#975657")
PAL["ButtonLisasu"] = _lin("#b1a399")


def _mesh(name, vertices, faces, material):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    return _finish(obj, material, True, name)


def _stroke(name, points, radius, material, loop=False):
    curve = bpy.data.curves.new(name, "CURVE")
    curve.dimensions = "3D"
    curve.resolution_u = 3
    curve.bevel_depth = radius
    curve.bevel_resolution = 1
    path = curve.splines.new("BEZIER")
    path.bezier_points.add(len(points) - 1)
    for knot, (x, y, z, weight) in zip(path.bezier_points, points):
        knot.co = (x, y, z)
        knot.handle_left_type = knot.handle_right_type = "AUTO"
        knot.radius = weight
    path.use_cyclic_u = loop
    obj = bpy.data.objects.new(name, curve)
    bpy.context.collection.objects.link(obj)
    _finish(obj, material, False, name)


def _bob_point(a, t, lift=0):
    # A high part over one brow opens into a diagonal fringe. The back
    # and sides hang almost straight below the widest part of the head.
    hem = .562 + .047 * (1 - cos(a)) / 2
    opening = max(0, 1 - (abs(a - .31) / (1.43 if a < .31 else .83)) ** 1.3)
    hem += .566 * sin(pi * opening / 2) ** .78
    # A small overlapping lock breaks the hairline at the part.
    hem -= .032 * exp(-((a - .47) / .105) ** 2)
    hem -= .039 * exp(-((a + .34) / .49) ** 2)
    hem += .012 * sin(14 * a) * (1 - opening)
    latitude = t * acos((hem - .865) / .422)
    bend = a + .44 * (1 - t) * sin(.31 - a)
    flute = .0045 * cos(18 * a + 1.3 * sin(3 * a)) * t
    radius = (.387 + flute + lift) * sin(min(latitude, pi / 2))
    radius *= 1 - .085 * max(0, latitude - pi / 2) ** 1.5
    x = radius * sin(bend) + .102 * (1 - t) ** 2
    y = -radius * cos(bend) + .007
    z = .865 + (.422 + lift) * cos(latitude)
    z -= .022 * exp(-((x - .102 + .09 * y) / .032) ** 2) * max(0, cos(latitude))
    return x, y, z


def _bob():
    count, rows = 72, 13
    verts = [_bob_point(0, 0)]
    faces = []
    for j in range(1, rows + 2):
        start = len(verts)
        for i in range(count):
            a = 2 * pi * (i / count - .5)
            x, y, z = _bob_point(a, min(j / rows, 1))
            if j > rows:
                x, y, z = .60 * x, .60 * y, z + .041
            verts.append((x, y, z))
            p, q = start + i, start + (i + 1) % count
            faces.append((0, p, q) if j == 1 else (p-count, p, q, q-count))
    faces.append(tuple(reversed(range(start, start + count))))
    _mesh("Chin-length bob", verts, faces, "HairLisasu")

    # Narrow satin highlights follow the sweep from crown to temple.
    for angle, begin, end, width in [(-1.19, .17, .90, .028), (-.87, .22, .84, .018),
                                      (1.12, .13, .91, .027), (1.37, .27, .85, .018),
                                      (2.26, .25, .87, .024), (-2.62, .24, .89, .024)]:
        verts, faces = [], []
        for j in range(15):
            f = j / 14
            t = begin + (end - begin) * f
            half = width * (.08 + .92 * sin(pi*f))
            verts.extend(_bob_point(a, t, .002) for a in (angle-half, angle+half))
            k = 2 * j
            if j:
                faces.append((k-2, k, k+1, k-1))
        _mesh("Combed highlight", verts, faces, "SheenLisasu")


def _glasses():
    for s in (-1, 1):
        rim = [(.027, .873), (.048, .900), (.151, .909), (.238, .905),
               (.240, .868), (.216, .808), (.150, .792), (.077, .799), (.044, .819)]
        _stroke("Slim upswept rim", [(s*x, -.388 + x*x, z, 1.12 if z > .87 else .73)
                                    for x, z in rim], .009, "FrameLisasu", True)
        _stroke("Temple", [(s*.238, -.331, .888, 1), (s*.291, -.257, .888, .94),
                           (s*.355, -.124, .873, .8)], .009, "FrameLisasu")
    _stroke("Bridge", [(-.029, -.388, .866, 1), (0, -.390, .876, 1),
                       (.029, -.388, .866, 1)], .0075, "FrameLisasu")


def _face_y(x, z):
    return -sqrt(.36**2 - x*x - (z-.86)**2)


def _smile():
    verts, faces = [], []
    for i in range(17):
        u = (i-8) / 8
        x = .101 * u
        top = .717 + .024 * u*u
        depth = .040 * (1 - .98 * u*u)
        for z in (top, top - depth*.13, top - depth*.64, top - depth):
            verts.append((x, _face_y(x, z)-.002, z))
        if i:
            for band in range(3):
                k = 4*i + band
                faces.append((k-4, k-3, k+1, k))
    mouth = _mesh("Smile", verts, faces, "SmileLisasu")
    mouth.data.materials.append(mat("BlouseLisasu"))
    for face in list(mouth.data.polygons)[1::3]:
        face.material_index = 1


def _jacket():
    # Horizontal sections give the coat a rounded shoulder, a little waist
    # suppression, and a flared hem. Leave the ivory blouse visible in the V.
    rows = [(.144, .209, .187, .27), (.157, .221, .195, .24),
            (.259, .254, .231, .07), (.319, .258, .236, .11),
            (.405, .251, .226, .31), (.432, .243, .219, .38),
            (.449, .237, .214, .43), (.475, .224, .204, .48),
            (.522, .177, .161, .56), (.549, .139, .127, .57)]
    def point(row, angle, lift=0):
        z, rx, ry, _ = row
        return (rx+lift)*sin(angle), -(ry+lift)*cos(angle), z

    verts, faces = [], []
    steps = 32
    for j, row in enumerate(rows):
        gap = row[3]
        for i in range(steps+1):
            verts.append(point(row, gap + (2*pi-2*gap)*i/steps))
            if i and j:
                k = len(verts)-1
                faces.append((k-steps-2, k-steps-1, k, k-1))
    coat = _mesh("Single-breasted blazer", verts, faces, "BlazerLisasu")
    coat.modifiers.new("Hem thickness", "SOLIDIFY").thickness = .010
    for s in (-1, 1):
        verts, faces = [], []
        for j, (row, width) in enumerate(zip(rows[2:], (.01, .13, .37, .41, .19, .37, .31, .10))):
            verts.extend(point(row, s*a, .009) for a in (row[3], row[3]+width))
            if j:
                k = 2*j
                quad = (k-2, k-1, k+1, k)
                faces.append(quad if s > 0 else quad[::-1])
        lapel = _mesh("Notched lapel", verts, faces, "LapelLisasu")
        lapel.modifiers.new("Fold", "SOLIDIFY").thickness = .005
    sphere(.012, point(rows[2], .13, .006), "ButtonLisasu", scale=(1, .48, 1), seg=10, rings=6)


def build():
    villager_base(hair=False, sprout=False)
    for obj in _built:
        part = obj.name.split(".")[0]
        if part == "Body":
            obj.data.materials[0] = mat("BlouseLisasu")
            obj.data.materials.append(mat("BlazerLisasu"))
            for face in obj.data.polygons:
                if face.center.z < -.075:
                    face.material_index = 1
        elif part in ("ArmL", "ArmR"):
            obj.data.materials[0] = mat("BlazerLisasu")
            obj.data.materials.append(mat("Skin"))
            for face in obj.data.polygons:
                if face.center.z < -.045:
                    face.material_index = 1
    _jacket()
    _bob()
    _glasses()
    _smile()
    for s in (-1, 1):
        brow = [(.064, .948, .45), (.121, .961, 1), (.170, .958, .78), (.201, .944, .18)]
        _stroke("Brow", [(s*x, _face_y(x,z)-.003, z, w) for x,z,w in brow], .009, "HairLisasu")
        sphere(.008, (s*.12-.009, -.364, .852), "Dot", scale=(1, .5, 1), seg=8, rings=4)
    sphere(.029, (0, -.352, .800), "Skin", scale=(1, .82, .75), seg=12, rings=7)
