"""Max's rounded, side-swept hair, straight brows, and small closed smile."""

PAL["HairMax"] = _lin("#302b2b")
PAL["SideMax"] = _lin("#282425")
PAL["LockMax"] = _lin("#3b3433")
PAL["BrowMax"] = _lin("#302726")
PAL["LipMax"] = _lin("#673e36")

_HEAD_R = .36
_HEAD_Z = .86

# World-space heights around the cut. Zero faces the camera and positive
# angles travel toward image-right. The dips at +/-70 form the sideburns,
# just in front of the ears.
_HAIRLINE = (
    (-180, .780), (-145, .798), (-110, .855), (-90, .891),
    (-81, .889), (-71, .843), (-66, .854), (-57, .965),
    (-49, 1.017), (-38, 1.015), (-26, 1.025), (-12, 1.038),
    (0, 1.046), (16, 1.060), (32, 1.083), (43, 1.092),
    (51, 1.064), (58, .974), (66, .859), (71, .845),
    (81, .890), (90, .891), (110, .855), (145, .798), (180, .780),
)


def _smooth(t):
    t = max(0.0, min(1.0, t))
    return t * t * (3.0 - 2.0 * t)


def _face_width(local_z):
    # Keep the forehead at its original width and ease into the oval chin.
    return 1.0 - .05 * _smooth((.012 - local_z) / .19)


def _narrow_chin(objects):
    for obj in objects:
        if obj.type != "MESH" or obj.dimensions.x <= .6:
            continue
        if not any(slot.material and slot.material.name == "Skin"
                   for slot in obj.material_slots):
            continue
        for vertex in obj.data.vertices:
            world_z = (obj.matrix_world @ vertex.co).z
            vertex.co.x *= _face_width(world_z - _HEAD_Z)
        obj.data.update()


def _mesh(name, vertices, faces, material):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    _finish(obj, material, True, name)
    return obj


def _rim_angle(degrees):
    degrees = (degrees + 180.0) % 360.0 - 180.0
    for (a, za), (b, zb) in zip(_HAIRLINE, _HAIRLINE[1:]):
        if degrees <= b:
            z = za + (zb - za) * (degrees - a) / (b - a)
            return math.acos((z - _HEAD_Z) / .381)


def _hair_point(degrees, level, inner=False, lift=0.0):
    az = math.radians(degrees)
    polar = _rim_angle(degrees) * (1.0 - level)
    nx = math.sin(polar) * math.sin(az)
    ny = -math.sin(polar) * math.cos(az)
    nz = math.cos(polar)

    if inner:
        radius = .377
    else:
        # Fullness grows continuously out of the short sides. Biasing it
        # toward +x lifts that shoulder of the dome without making a spike.
        crown = _smooth((nz - .20) / .77)
        radius = .381 + crown * (.034 + .024 * nx - .008 * ny) + lift
    return (radius * nx, radius * ny, _HEAD_Z + radius * nz)


def _hair_cap():
    # Both skins follow the sphere, including the underside of the fringe.
    # A flat disk across the opening would pass through the head. Two-degree
    # columns also keep the sloping faces at the sideburns close to the sphere.
    columns, rows = 180, 48
    vertices, faces, side_faces = [], [], []
    for inner in (False, True):
        start = len(vertices)
        for row in range(rows):
            level = row / rows
            for col in range(columns):
                degrees = -180 + 360 * col / columns
                vertices.append(_hair_point(degrees, level, inner))
                if row:
                    a = start + (row - 1) * columns + col
                    b = start + (row - 1) * columns + (col + 1) % columns
                    face = (a, b, b + columns, a + columns)
                    # Keep the temple and nape in the same dark family.
                    if not inner and vertices[a][2] < 1.009:
                        side_faces.append(len(faces))
                    faces.append(face[::-1] if inner else face)

        pole = len(vertices)
        vertices.append(_hair_point(0, 1, inner))
        last = pole - columns
        for col in range(columns):
            face = (last + col, last + (col + 1) % columns, pole)
            faces.append(face[::-1] if inner else face)

    inner_start = rows * columns + 1
    for col in range(columns):
        nxt = (col + 1) % columns
        faces.append((col, inner_start + col, inner_start + nxt, nxt))

    cap = _mesh("Max rounded cut", vertices, faces, "HairMax")
    cap.data.materials.append(mat("SideMax"))
    for index in side_faces:
        cap.data.polygons[index].material_index = len(cap.data.materials) - 1


def _lock(name, left, right, root, tip, width, material):
    # Each lock follows the dome. Its broad middle catches the light and its
    # narrow right end settles into the next layer. The underside intersects
    # the cap so the lock reads as part of the haircut from the side as well.
    steps, bands = 52, 10
    vertices, faces = [], []
    stride = bands + 1
    for underside in (False, True):
        start = len(vertices)
        for i in range(steps + 1):
            t = i / steps
            degrees = left + (right - left) * t
            belly = math.sin(math.pi * t)
            center = root + (tip - root) * t + .060 * belly
            half_width = width * (.035 + .965 * belly ** .78)
            for j in range(stride):
                across = 2 * j / bands - 1
                level = center + across * half_width
                lift = -.004 if underside else (
                    -.001 + .013 * belly * (1 - across * across)
                )
                vertices.append(_hair_point(degrees, level, lift=lift))
                if i and j:
                    a = start + (i - 1) * stride + j - 1
                    face = (a, a + stride, a + stride + 1, a + 1)
                    faces.append(face[::-1] if underside else face)

    layer = (steps + 1) * stride
    boundary = (
        [i * stride for i in range(steps + 1)]
        + [steps * stride + j for j in range(1, stride)]
        + [i * stride + bands for i in reversed(range(steps))]
        + list(reversed(range(1, bands)))
    )
    for i, a in enumerate(boundary):
        b = boundary[(i + 1) % len(boundary)]
        faces.append((b, a, a + layer, b + layer))
    _mesh(name, vertices, faces, material)


def _face_y(x, z):
    local_z = z - _HEAD_Z
    original_x = x / _face_width(local_z)
    return -math.sqrt(_HEAD_R ** 2 - original_x ** 2 - local_z ** 2)


def _brow(side):
    brow = sphere(1, (0, 0, 0), "BrowMax", seg=32, rings=16)
    for vertex in brow.data.vertices:
        u, depth, v = vertex.co
        # A rounded rectangle keeps the inner end blunt. The centerline
        # rises toward the temple on each side, giving Max his stern brows.
        along = math.copysign(abs(u) ** .52, u)
        across = math.copysign(abs(v) ** .52, v)
        x = side * (.124 + .081 * along)
        z = .941 + .013 * along + .020 * across * (1 - .10 * along)
        vertex.co = (x, _face_y(x, z) - .003 + .008 * depth, z)
    brow.data.update()


def _smile():
    mouth = sphere(1, (0, 0, 0), "LipMax", seg=28, rings=12)
    for vertex in mouth.data.vertices:
        u, depth, v = vertex.co
        x = .052 * u
        z = .708 + .011 * u * u + .0055 * v
        vertex.co = (x, _face_y(x, z) - .002 + .005 * depth, z)
    mouth.data.update()


def build():
    first = len(_built)
    villager_base(hair=False, sprout=False)
    # outfit: crewneck sweater with a chest pocket
    crew_neck()
    chest_pocket()
    hem()
    bpy.context.view_layer.update()
    _narrow_chin(_built[first:])

    _hair_cap()
    _lock("Max low swept fringe", -56, 39, .055, .115, .078, "LockMax")
    _lock("Max middle sweep", -69, 55, .185, .247, .104, "HairMax")
    _lock("Max upper sweep", -84, 66, .337, .395, .112, "LockMax")
    _lock("Max crown sweep", -100, 81, .505, .550, .098, "HairMax")

    for side in (-1, 1):
        sphere(.052, (.351 * side, -.011, .843), "Skin",
               scale=(.54, .68, 1), seg=12, rings=8)
        _brow(side)
    sphere(.034, (0, -.350, .784), "Skin",
           scale=(1, .72, .82), seg=12, rings=8)
    _smile()
