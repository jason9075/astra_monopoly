"""Marco's brushed-up quiff and full, tapered brows."""

PAL["HairMarco"] = _lin("#201e20")
PAL["BrowMarco"] = _lin("#352b2a")
PAL["SmileMarco"] = _lin("#995f59")


def _quiff():
    # Start the shell just inside the scalp. The forehead stays open while the
    # sides follow the head closely down to a little point in front of each ear.
    segments = 96
    levels = (-0.05, 0, 0.05, 0.12, 0.21, 0.32, 0.44, 0.56, 0.68, 0.8, 0.9, 0.96)
    vertices = []
    faces = []
    for row, level in enumerate(levels):
        t = max(0, level)
        for col in range(segments):
            flow = math.tau * col / segments - math.pi
            angle = flow + 1.75 * t - 0.35 * t * t
            angle = (angle + math.pi) % math.tau - math.pi
            front = max(0, math.cos(angle))
            temple = math.exp(-((abs(angle) - 1.28) / 0.135) ** 2)
            rim = 1.76 - 0.84 * front ** 1.3 + 0.22 * temple
            polar = rim * (1 - t)
            # Bend the broad combed sections from the side part over the top.
            wave = (0.5 + 0.5 * math.cos(8 * flow + 0.4 * math.sin(3 * flow))) ** 2
            part = math.exp(-((flow + 0.91) / 0.18) ** 2)
            lift = math.sin(math.pi * t) ** 0.85
            relief = lift * (0.035 * wave - 0.024 * part)
            radius = 0.37 + front * (relief + 0.044 * lift)
            if level < 0:
                radius = 0.348
            width = radius * math.sin(polar)
            x = width * math.sin(angle) - 0.045 * t * t
            y = -width * math.cos(angle) + 0.025 * t * t
            z = 0.86 + radius * math.cos(polar) + 0.075 * t
            z += lift * front * (0.093 - 0.062 * math.sin(angle) + relief)
            vertices.append((x, y, z))
            if row:
                lower = (row - 1) * segments
                upper = row * segments
                nxt = (col + 1) % segments
                faces.append((lower + col, lower + nxt, upper + nxt, upper + col))
    tip = len(vertices)
    vertices.append((-0.045, 0.025, 1.305))
    last = tip - segments
    for col in range(segments):
        faces.append((last + col, last + (col + 1) % segments, tip))
    mesh = bpy.data.meshes.new("Swept quiff")
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    quiff = bpy.data.objects.new("Swept quiff", mesh)
    bpy.context.collection.objects.link(quiff)
    _finish(quiff, "HairMarco", True, "Swept quiff")


def _face_stroke(stations, material):
    # Each station is an oval cross-section hugging the round face.
    vertices = []
    faces = []
    sides = 8
    for row, (x, z, height) in enumerate(stations):
        for side in range(sides):
            a = math.tau * side / sides
            pz = z + height * math.sin(a)
            surface = -math.sqrt(0.36 ** 2 - x * x - (pz - 0.86) ** 2)
            vertices.append((x, surface - 0.002 - 0.006 * math.cos(a), pz))
            if row:
                start = (row - 1) * sides
                nxt = (side + 1) % sides
                faces.append((start + side, start + sides + side,
                              start + sides + nxt, start + nxt))
    faces.extend([tuple(range(sides)), tuple(reversed(range(len(vertices) - sides, len(vertices))))])
    mesh = bpy.data.meshes.new(material)
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    stroke = bpy.data.objects.new(material, mesh)
    bpy.context.collection.objects.link(stroke)
    _finish(stroke, material, True, material)


def build():
    villager_base(hair=False, sprout=False)
    _quiff()
    for side in (-1, 1):
        ear = sphere(0.054, (0.346 * side, -0.016, 0.832), "Skin",
                     scale=(0.60, 0.68, 1), seg=12, rings=8)
        ear.rotation_euler.y = side * 0.12
        brow = [(0.051, 0.950, 0.006), (0.062, 0.954, 0.015),
                (0.108, 0.953, 0.019), (0.149, 0.957, 0.016),
                (0.177, 0.952, 0.010), (0.204, 0.939, 0.002)]
        _face_stroke(sorted((side * x, z, h) for x, z, h in brow), "BrowMarco")
    _face_stroke([(-0.058, 0.704, 0.002), (-0.034, 0.699, 0.004),
                  (0, 0.698, 0.005), (0.035, 0.700, 0.004),
                  (0.060, 0.708, 0.002)], "SmileMarco")
