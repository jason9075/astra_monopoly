"""Max's close taper and swept black forelock."""

PAL["HairMax"] = _lin("#28292f")
PAL["TaperMax"] = _lin("#353439")
PAL["BrowMax"] = _lin("#322e30")
PAL["LipMax"] = _lin("#9a645e")
PAL["MoleMax"] = _lin("#785b51")


def _hair(cropped):
    # Heights along the cut, from the forehead around the ear to the nape.
    # The longer top ends above the clipped sides and lifts at the part.
    if cropped:
        edge = [(0, 1.135), (38, 1.133), (50, 1.108), (64, .982),
                (72, .873), (78, .854), (86, .900), (99, .885),
                (122, .808), (150, .784), (180, .779)]
    else:
        edge = [(0, 1.082), (36, 1.090), (52, 1.075), (70, 1.028),
                (90, 1.008), (125, .994), (180, .981)]

    segments = 48 if cropped else 88
    levels = ((-.03, 0, .1, .29, .56, .82) if cropped else
              (-.03, 0, .035, .08, .14, .21, .28, .35, .42, .49, .56, .63, .70, .77, .84, .91, .96))
    vertices, faces = [], []
    for row, level in enumerate(levels):
        t = max(0, level)
        for col in range(segments):
            degrees = 360 * col / segments - 180
            angle = math.radians(degrees)
            for (a, za), (b, zb) in zip(edge, edge[1:]):
                if abs(degrees) <= b:
                    rim = za + (zb - za) * (abs(degrees) - a) / (b - a)
                    break
            front = max(0, math.cos(angle))
            if not cropped:
                rim += .057 * math.sin(angle) * front
            polar = math.acos((rim - .86) / .36) * (1 - t)
            nx = math.sin(polar) * math.sin(angle)
            ny = -math.sin(polar) * math.cos(angle)
            nz = math.cos(polar)
            radius = .366
            if not cropped:
                # Broad, shallow comb marks curve across the crown and meet
                # the recessed part above the closer-cut temple.
                part_x = .48 - .11 * ny
                part = math.exp(-((nx - part_x) / .080) ** 2)
                sweep = (1 - math.tanh((nx - part_x) * 7)) / 2
                phase = 23 * (ny - .22 * nx + .36 * nx ** 2)
                roll = (.5 + .5 * math.cos(phase)) ** 2
                fullness = (.4 + .6 * nz) * (.7 - .3 * ny)
                radius += .009 + fullness * (.043 * sweep + .015 * roll - .023 * part)
            if level < 0:
                radius = .349 if cropped else .359
            vertices.append((radius * nx, radius * ny, .86 + radius * nz))
            if row:
                lo = (row - 1) * segments
                nxt = (col + 1) % segments
                faces.append((lo + col, lo + nxt, lo + segments + nxt, lo + segments + col))

    last = len(vertices) - segments
    tip = len(vertices)
    vertices.append((0, 0, 1.226 if cropped else 1.275))
    for col in range(segments):
        faces.append((last + col, last + (col + 1) % segments, tip))
    mesh = bpy.data.meshes.new("Clipped sides" if cropped else "Side-parted top")
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(mesh.name, mesh)
    bpy.context.collection.objects.link(obj)
    _finish(obj, "TaperMax" if cropped else "HairMax", True, mesh.name)


def _face_mark(x, z, width, height, material, side=0, arch=0):
    # Wrap the mark around the face so the tapered brow tails sit on the skin.
    mark = sphere(1, (0, 0, 0), material, seg=16, rings=8)
    for vertex in mark.data.vertices:
        u, depth, v = vertex.co
        px = x + width * u
        pz = z + arch * (1 - u * u) + height * v * (1 - .40 * side * u)
        surface = -math.sqrt(.36 ** 2 - px ** 2 - (pz - .86) ** 2)
        vertex.co = (px, surface - .002 + .005 * depth, pz)


def build():
    villager_base(hair=False, sprout=False)
    _hair(cropped=True)
    _hair(cropped=False)
    for side in (-1, 1):
        sphere(.052, (.351 * side, -.011, .843), "Skin",
               scale=(.54, .68, 1), seg=12, rings=8)
        _face_mark(.124 * side, .933, .081, .017, "BrowMax", side, .009)
    sphere(.034, (0, -.350, .784), "Skin", scale=(1, .72, .82), seg=12, rings=8)
    _face_mark(0, .707, .066, .006, "LipMax", arch=-.005)
    _face_mark(.204, .709, .0055, .0055, "MoleMax")
