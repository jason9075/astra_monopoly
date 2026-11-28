"""Jonas — short upright crew cut, fine silver glasses, and a small smile."""
import math
from mathutils import Vector

PAL["HairJonas"] = _lin("#201e22")
PAL["BrowJonas"] = _lin("#302d30")
PAL["WireJonas"] = _lin("#bdbdc1")
PAL["LipJonas"] = _lin("#392b29")
PAL["MoleJonas"] = _lin("#99634e")

_HEAD_Z = .86


def _mesh(name, vertices, faces, material, smooth=True):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    return _finish(obj, material, smooth, name)


def _crop():
    segments = 192
    rows = 56
    outer_radius = .391
    inner_radius = .379
    angles = [math.tau * i / segments for i in range(segments)]

    def hem_angle(a):
        front = math.cos(a)
        temple = min(1., max(0., (front - .16) / .58))
        temple = temple * temple * (3. - 2. * temple)
        root_z = .843 + .244 * temple + .042 * min(0., front)

        # An asymmetric triangular wave gives each fringe point a long edge
        # and a short return. Warping its phase varies the widths at the brow.
        phase = (15. * a + .76 * math.sin(3. * a + .4)
                 + .39 * math.sin(5. * a)) / math.tau
        u = phase % 1.
        tooth = min(u / .68, (1. - u) / .32)
        depth = (.004 + .015 * max(0., front)) * (1. + .23 * math.sin(7. * a))
        return math.acos((root_z - depth * tooth - _HEAD_Z) / outer_radius)

    hems = [hem_angle(a) for a in angles]

    # Use angular distance from the pole as the radius of a flat design
    # disk. A lock can then cross the pole or the azimuth seam continuously.
    locks = []
    golden_angle = math.pi * (3. - math.sqrt(5.))
    for i in range(26):
        a = .41 + golden_angle * i + .095 * math.sin(2.61 * i)
        distance = .98 * math.sqrt((i + .45) / 26)
        sx = distance * math.sin(a)
        sy = .065 - distance * math.cos(a)

        # Put the actual apex on a mesh sample so a narrow point survives
        # triangulation. Leave a little room above the front hairline.
        azimuth = math.atan2(sx, -sy)
        column = round(segments * azimuth / math.tau) % segments
        row = min(rows - 4, round(rows * math.hypot(sx, sy) / hems[column]))
        polar = hems[column] * row / rows
        sx = polar * math.sin(angles[column])
        sy = -polar * math.cos(angles[column])

        height = .050 + .020 * math.sin(2.39 * i + .7)
        width = .235 + .045 * math.sin(1.73 * i + .5)
        length = .345 + .055 * math.cos(2.13 * i)
        heading = .43 * math.sin(2.03 * i) + .25 * sx
        lean_x = .14 * math.sin(1.91 * i) + .08 * sx
        lean_y = .19 + .08 * math.cos(1.67 * i)
        locks.append((sx, sy, math.cos(heading), math.sin(heading),
                      width, length, height, lean_x, lean_y))

    def brush_offset(x, y):
        # Each lock has a broad foot extending forward of its point. Its
        # flanks taper to zero slope at the root. Overlapping feet blend
        # their lean so a valley never splits the continuous scalp surface.
        peak = weight_sum = drift_x = drift_y = 0.
        for sx, sy, c, s, width, length, height, lean_x, lean_y in locks:
            dx, dy = x - sx, y - sy
            across = (c * dx - s * dy) / width
            along = (s * dx + c * dy) / length
            along *= .83 if along < 0. else 1.22
            d2 = across * across + along * along
            if d2 >= 1.:
                continue
            d = math.sqrt(d2)
            lift = height * (1. - d) ** 2 * (1. + .65 * d)
            peak = max(peak, lift)
            weight = lift * lift
            weight_sum += weight
            drift_x += weight * lean_x
            drift_y += weight * lean_y
        if weight_sum:
            return peak * drift_x / weight_sum, peak * drift_y / weight_sum, peak
        return 0., 0., 0.

    vertices, faces = [], []

    def add_vertex(radius, polar, a, outer):
        sa, ca = math.sin(a), math.cos(a)
        dx, dy, dz = brush_offset(polar * sa, -polar * ca) if outer else (0., 0., 0.)
        width = radius * math.sin(polar)
        vertices.append((width * sa + dx, -width * ca + dy,
                         _HEAD_Z + radius * math.cos(polar) + dz))
        return len(vertices) - 1

    def shell(outer):
        radius = outer_radius if outer else inner_radius
        pole = add_vertex(radius, 0., 0., outer)
        previous = None
        for row in range(1, rows + 1):
            ring = [add_vertex(radius, hem * row / rows, a, outer)
                    for a, hem in zip(angles, hems)]
            for i, b in enumerate(ring):
                j = (i + 1) % segments
                c = ring[j]
                if previous is None:
                    faces.append((pole, b, c) if outer else (pole, c, b))
                else:
                    a, d = previous[i], previous[j]
                    if outer:
                        faces.extend(((a, b, c), (a, c, d)))
                    else:
                        faces.extend(((a, c, b), (a, d, c)))
            previous = ring
        return previous

    outer = shell(True)
    inner = shell(False)
    for i, a in enumerate(outer):
        j = (i + 1) % segments
        faces.extend(((a, inner[i], inner[j]), (a, inner[j], outer[j])))

    # A plane perpendicular to a triangle's mean radial direction bounds
    # the whole triangle. Checking all three projections also covers every
    # edge midpoint and face interior, including the underside of the hem.
    centre = Vector((0., 0., _HEAD_Z))
    radial = [Vector(v) - centre for v in vertices]
    for i, j, k in faces:
        a, b, c = radial[i], radial[j], radial[k]
        normal = (a + b + c).normalized()
        if min(normal.dot(a), normal.dot(b), normal.dot(c)) < .370:
            raise ValueError("Jonas crop falls inside the required head clearance")

    _mesh("Jonas brush cut", vertices, faces, "HairJonas", smooth=True)


def _stroke(name, points, material, radius):
    """Sweep a capped tube through (x, y, z, relative width) samples."""
    centres = [Vector(p[:3]) for p in points]
    vertices, faces = [], []
    sides = 8
    # Transport the section along the path so the wire can turn toward the ear.
    axis = Vector((0., 1., 0.))
    for i, centre in enumerate(centres):
        tangent = (centres[min(i + 1, len(points) - 1)]
                   - centres[max(0, i - 1)]).normalized()
        axis = (axis - tangent * axis.dot(tangent)).normalized()
        across = tangent.cross(axis)
        for k in range(sides):
            a = math.tau*k/sides
            vertices.append(centre + radius*points[i][3] *
                            (axis*math.cos(a) + across*math.sin(a)))
        if i:
            for k in range(sides):
                n = (k + 1) % sides
                base = (i - 1)*sides
                faces.append((base+k, base+n, base+sides+n, base+sides+k))
    faces.append(tuple(reversed(range(sides))))
    faces.append(tuple(range(len(vertices) - sides, len(vertices))))
    _mesh(name, vertices, faces, material)


def _face_y(x, z):
    return -math.sqrt(.36**2 - x*x - (z - _HEAD_Z)**2)


def _face_mark(name, samples, material, radius):
    points = [(x, _face_y(x, z) - .001, z, width) for x, z, width in samples]
    _stroke(name, points, material, radius)


def _glasses():
    def wire_y(x):
        return -.382 + .76*x*x

    for side in (-1, 1):
        # The upper wire follows a wide, shallow rounded rectangle. A finer
        # lower edge gives the lens the light outline in the concept.
        for upper in (True, False):
            points = []
            for i in range(33):
                a = math.pi*i/32
                c = math.cos(a)
                x = side * (.140 + .117*math.copysign(abs(c)**.52, c))
                height = math.sin(a)**.55
                z = .852 + (.053 if upper else -.055)*height
                points.append((x, wire_y(x), z, 1.))
            _stroke("Silver brow wire" if upper else "Fine lower lens edge",
                    points, "WireJonas", .0038 if upper else .0017)

        _stroke("Silver temple", [
            (side*.257, wire_y(.257), .852, 1.),
            (side*.272, -.316, .855, 1.2),
            (side*.309, -.248, .857, 1.),
            (side*.350, -.149, .856, 1.),
            (side*.369, -.065, .849, .92),
            (side*.371, .015, .830, .72),
        ], "WireJonas", .004)
    _stroke("Silver bridge", [
        (-.023, wire_y(.023), .852, 1.), (-.018, -.385, .860, 1.),
        (-.009, -.387, .864, 1.), (0., -.388, .865, 1.),
        (.009, -.387, .864, 1.), (.018, -.385, .860, 1.),
        (.023, wire_y(.023), .852, 1.),
    ], "WireJonas", .004)


def build():
    villager_base(hair=False, sprout=False)
    # outfit: plain tee
    crew_neck("RibLight")
    _crop()
    for side in (-1, 1):
        brow = [(.063, .944, .55), (.077, .950, .86), (.104, .957, 1.),
                (.134, .960, 1.), (.162, .958, .92), (.184, .951, .72),
                (.197, .943, .35)]
        _face_mark("Gently arched brow", [(side*x, z, w) for x, z, w in brow],
                   "BrowJonas", .011)

    sphere(.029, (0., _face_y(0., .794), .794), "Skin",
           scale=(1.05, .65, .76), seg=16, rings=10)
    _face_mark("Small smile", [
        (-.059, .735, .42), (-.049, .729, .82), (-.032, .723, .95),
        (-.016, .721, 1.), (0., .720, 1.), (.016, .721, 1.),
        (.032, .723, .95), (.049, .729, .82), (.059, .736, .42),
    ], "LipJonas", .005)
    sphere(.007, (-.030, _face_y(-.030, .660) - .001, .660), "MoleJonas",
           scale=(1., .65, 1.), seg=12, rings=8, name="Chin mole")
    _glasses()
