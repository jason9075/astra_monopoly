"""Marco's lifted, left-swept crop, straight brows, and closed smile."""

import math

PAL["HairMarco"] = _lin("#29272d")
PAL["BrowMarco"] = _lin("#292629")
PAL["SmileMarco"] = _lin("#49332f")


def _mesh_object(name, vertices, faces, material):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    _finish(obj, material, True, name)


def _hair():
    # Each lock has a broad root, a raised point, and a short return face.
    # Tip positions are unit-sphere x/y coordinates on the upper hemisphere.
    # The staggered depths put several tips directly on the front silhouette.
    #                    tip x   tip y   length  half-width  lift   sweep in y
    layout = (
        (-0.54, -0.70, 0.38, 0.19, 0.020, -0.32),
        (-0.06, -0.83, 0.46, 0.21, 0.026, -0.40),
        ( 0.42, -0.74, 0.48, 0.22, 0.025, -0.27),
        ( 0.77, -0.46, 0.44, 0.19, 0.028, -0.18),
        (-0.70, -0.09, 0.34, 0.19, 0.023,  0.22),
        (-0.32,  0.04, 0.43, 0.23, 0.033,  0.10),
        ( 0.17, -0.08, 0.51, 0.25, 0.031, -0.22),
        ( 0.57,  0.07, 0.46, 0.22, 0.034,  0.24),
        ( 0.86, -0.02, 0.40, 0.18, 0.032, -0.07),
        (-0.43,  0.58, 0.39, 0.21, 0.022,  0.31),
        ( 0.09,  0.67, 0.48, 0.24, 0.025,  0.36),
        ( 0.63,  0.51, 0.46, 0.21, 0.027,  0.18),
    )
    locks = []
    for x, y, length, width, lift, drift in layout:
        z = math.sqrt(1.0 - x * x - y * y)
        # Project the desired +x sweep into the tangent plane at this tip.
        along = x + drift * y
        dx, dy, dz = 1.0 - along * x, drift - along * y, -along * z
        norm = math.sqrt(dx * dx + dy * dy + dz * dz)
        dx, dy, dz = dx / norm, dy / norm, dz / norm
        sx, sy, sz = y * dz - z * dy, z * dx - x * dz, x * dy - y * dx
        locks.append((x, y, z, dx, dy, dz, sx, sy, sz, length, width, lift))

    def smoothstep(value):
        t = min(1.0, max(0.0, value))
        return t * t * (3.0 - 2.0 * t)

    def fringe_point(angle, tip, left, right):
        # Unequal slopes give the exposed edge a long sweep and a short notch.
        span = left if angle < tip else right
        return max(0.0, 1.0 - abs(angle - tip) / span)

    def hairline(a):
        front = max(0.0, math.cos(a))
        back = max(0.0, -math.cos(a))
        temple = math.exp(-((abs(a) - 1.24) / 0.13) ** 2)
        points = (0.095 * fringe_point(a, -0.27, 0.30, 0.085)
                  + 0.115 * fringe_point(a, 0.38, 0.39, 0.10))
        return 1.46 - 0.59 * front ** 1.7 + 0.47 * back + 0.24 * temple + points

    def outer_radius(x, y, z):
        # Lift the whole front and crown first, so the roots have volume too.
        # The short sides and nape share one quiet, close-fitting surface.
        crown = smoothstep((z - 0.16) / 0.70)
        radius = 0.381 + 0.022 * crown
        relief = 0.0
        for tx, ty, tz, dx, dy, dz, sx, sy, sz, length, width, lift in locks:
            facing = x * tx + y * ty + z * tz
            if facing < 0.82:
                continue
            u = (x * dx + y * dy + z * dz) / facing
            if u <= -length or u >= 0.060:
                continue
            v = abs((x * sx + y * sy + z * sz) / facing)
            progress = (u + length) / length
            # The sides converge toward the point. A small shoulder on either
            # side of the peak keeps its return face visible at pawn scale.
            breadth = width * (1.0 - 0.64 * min(1.0, progress))
            across = max(0.0, 1.0 - (v / breadth) ** 2)
            rise = smoothstep(progress) if u < 0.0 else 1.0 - u / 0.060
            relief = max(relief, lift * rise * across)
        return radius + relief

    vertices = []
    faces = []
    segments = 240
    rows = 84
    angles = [math.tau * i / segments - math.pi for i in range(segments)]
    columns = [(math.sin(a), -math.cos(a), hairline(a)) for a in angles]

    def vertex(x, y, z, inner):
        r = 0.378 if inner else outer_radius(x, y, z)
        index = len(vertices)
        vertices.append((r * x, r * y, 0.86 + r * z))
        return index

    def shell(inner):
        pole = vertex(0.0, 0.0, 1.0, inner)
        previous = None
        for row in range(1, rows + 1):
            ring = []
            for ax, ay, hem in columns:
                polar = hem * row / rows
                width = math.sin(polar)
                ring.append(vertex(ax * width, ay * width, math.cos(polar), inner))
            for i, current in enumerate(ring):
                j = (i + 1) % segments
                upper = pole if previous is None else previous[i]
                tri = (upper, current, ring[j])
                faces.append(tri[::-1] if inner else tri)
                if previous is not None:
                    tri = (upper, ring[j], previous[j])
                    faces.append(tri[::-1] if inner else tri)
            previous = ring
        return previous

    outer = shell(False)
    inner = shell(True)
    for i in range(segments):
        j = (i + 1) % segments
        faces.extend(((outer[i], inner[i], inner[j]),
                      (outer[i], inner[j], outer[j])))

    # Certify the entire flat face, including its edges and interior. If all
    # three vertices project beyond .370 on one unit axis, every convex
    # combination of those vertices does too. This also covers the thin hem.
    centered = [(x, y, z - 0.86) for x, y, z in vertices]
    for ia, ib, ic in faces:
        a, b, c = centered[ia], centered[ib], centered[ic]
        nx, ny, nz = a
        minimum = 0.370 * math.sqrt(nx * nx + ny * ny + nz * nz)
        for x, y, z in (a, b, c):
            if x * nx + y * ny + z * nz < minimum:
                raise ValueError("Marco hair facet failed the head clearance check")

    _mesh_object("Marco swept crop", vertices, faces, "HairMarco")


def _face_stroke(name, stations, material, depth):
    # Each oval follows the curvature of the forehead or chin, including
    # across its height. The shallow back edge seats the stroke in the face.
    vertices = []
    faces = []
    sides = 12
    for row, (x, z, height) in enumerate(stations):
        for side in range(sides):
            a = math.tau * side / sides
            pz = z + height * math.sin(a)
            surface = -math.sqrt(0.36 ** 2 - x * x - (pz - 0.86) ** 2)
            vertices.append((x, surface - 0.002 - depth * math.cos(a), pz))
        if row:
            start = (row - 1) * sides
            for side in range(sides):
                nxt = (side + 1) % sides
                faces.append((start + side, start + sides + side,
                              start + sides + nxt, start + nxt))
    faces.append(tuple(range(sides)))
    faces.append(tuple(reversed(range(len(vertices) - sides, len(vertices)))))
    _mesh_object(name, vertices, faces, material)


def build():
    villager_base(hair=False, sprout=False)
    # outfit: knit crewneck
    crew_neck()
    _hair()

    brow = ((0.054, 0.945, 0.003), (0.058, 0.946, 0.010),
            (0.068, 0.948, 0.014), (0.102, 0.951, 0.016),
            (0.143, 0.952, 0.016), (0.164, 0.951, 0.014),
            (0.178, 0.947, 0.009), (0.189, 0.942, 0.002))
    for side in (-1, 1):
        ear = sphere(0.054, (0.348 * side, -0.025, 0.832), "Skin",
                     scale=(0.69, 0.68, 1.0), seg=16, rings=10)
        ear.rotation_euler.y = side * 0.12
        stations = sorted((side * x, z, h) for x, z, h in brow)
        name = "Marco brow L" if side < 0 else "Marco brow R"
        _face_stroke(name, stations, "BrowMarco", 0.008)

    smile = ((-0.055, 0.713, 0.0015), (-0.051, 0.711, 0.004),
             (-0.036, 0.705, 0.0045), (-0.018, 0.702, 0.0045),
             (0.000, 0.701, 0.0045), (0.018, 0.702, 0.0045),
             (0.036, 0.705, 0.0045), (0.051, 0.711, 0.004),
             (0.055, 0.713, 0.0015))
    _face_stroke("Marco closed smile", smile, "SmileMarco", 0.007)
