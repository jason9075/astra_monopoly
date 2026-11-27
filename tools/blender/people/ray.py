"""Ray's short black crop with its longer, side-swept fringe."""

PAL["HairRay"] = _lin("#202125")
PAL["BrowRay"] = _lin("#3a3331")
PAL["LipRay"] = _lin("#965f59")


def _crop():
    # Polar angle of the cut edge, traced from the nape around the forehead.
    # The long panel falls to the viewer's left; the part opens on the right.
    hairline = [
        (-180, 116), (-118, 108), (-93, 96), (-80, 98), (-73, 88),
        (-57, 83), (-49, 82), (-43, 72), (-33, 75), (-27, 63),
        (-19, 68), (-13, 56), (-6, 62), (1, 54), (8, 55),
        (18, 47), (27, 49), (40, 54), (53, 59), (64, 73),
        (72, 91), (78, 98), (85, 92), (99, 98), (123, 109), (180, 116),
    ]
    count = 96
    levels = (0, .035, .10, .20, .33, .47, .61, .75, .87, .95)
    vertices, faces = [], []
    for i in range(count):
        azimuth = -180 + 360 * i / count
        for (a, p), (b, q) in zip(hairline, hairline[1:]):
            if a <= azimuth <= b:
                rim = math.radians(p + (q - p) * (azimuth - a) / (b - a))
                break
        angle = math.radians(azimuth)
        front = max(0, math.cos(angle))
        # Combed ridges turn toward the part as they climb from fringe to crown.
        groove = (0.5 + 0.5 * math.cos(13 * angle + 1.3 * math.sin(3 * angle))) ** 2
        part = math.exp(-((azimuth - 20) / 8) ** 2)
        for j, t in enumerate(levels):
            polar = rim * (1 - t)
            fullness = math.sin(math.pi * t)
            flow = angle + math.sin(math.radians(20) - angle) * (0.72 * t + 0.44 * fullness)
            relief = (0.011 + 0.015 * front) * groove - 0.031 * part
            radius = 0.369 + fullness * (0.015 + relief * (1 - t))
            # A few ends kick out above the close-cut temple on the short side.
            flick = math.exp(-((azimuth - 79) / 23) ** 2 - ((t - 0.34) / 0.18) ** 2)
            radius += flick * (0.015 + 0.024 * groove)
            radius += 0.012 * front * (1 - t) * groove
            width = radius * math.sin(polar)
            x = width * math.sin(flow) + 0.046 * t ** 2
            y = -width * math.cos(flow) + 0.035 * t ** 2
            z = 0.86 + radius * math.cos(polar) + 0.048 * t
            z += 0.027 * fullness * front * (1 - math.sin(angle))
            vertices.append((x, y, z))
            if j:
                lo = i * len(levels) + j - 1
                nxt = ((i + 1) % count) * len(levels) + j - 1
                faces.append((lo, nxt, nxt + 1, lo + 1))

    crown = len(vertices)
    vertices.append((0.046, 0.035, 1.277))
    for i in range(count):
        lo = i * len(levels)
        nxt = ((i + 1) % count) * len(levels)
        faces.append((lo + len(levels) - 1, nxt + len(levels) - 1, crown))
        # Roll the cut edge back into the head so the fringe has thickness.
        x, y, z = vertices[lo]
        vertices.append((0.93 * x, 0.93 * y, 0.86 + 0.93 * (z - 0.86)))
        faces.append((nxt, lo, crown + 1 + i, crown + 1 + (i + 1) % count))
    mesh = bpy.data.meshes.new("Side-swept crop")
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    hair = bpy.data.objects.new(mesh.name, mesh)
    bpy.context.collection.objects.link(hair)
    _finish(hair, "HairRay", True, mesh.name)


def _face_mark(x, z, width, height, material, arch=0, taper=0):
    # Bend a flattened oval along the cheek so its ends stay against the skin.
    mark = sphere(1, (0, 0, 0), material, seg=16, rings=8)
    for vertex in mark.data.vertices:
        u, depth, v = vertex.co
        px = x + width * u
        pz = z + height * v * (1 - taper * u) + arch * (1 - u * u)
        py = -math.sqrt(0.36 ** 2 - px ** 2 - (pz - 0.86) ** 2)
        vertex.co = (px, py - 0.002 + 0.006 * depth, pz)


def build():
    villager_base(hair=False, sprout=False)
    _crop()
    for side in (-1, 1):
        sphere(0.054, (side * 0.346, -0.008, 0.835), "Skin",
               scale=(0.55, 0.64, 1), seg=12, rings=8)
        _face_mark(side * 0.127, 0.937, 0.074, 0.012, "BrowRay",
                   arch=0.012, taper=side * 0.45)
    sphere(0.038, (0, -0.349, 0.783), "Skin", scale=(1, 0.64, 0.80),
           seg=12, rings=8)
    _face_mark(0, 0.699, 0.057, 0.005, "LipRay", arch=0.005)
