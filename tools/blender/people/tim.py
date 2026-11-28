"""Tim's rounded crop, clipped temples and shirt collar."""

PAL["HairTim"] = _lin("#252226")
PAL["TaperTim"] = _lin("#393338")
PAL["BrowTim"] = _lin("#433637")
PAL["LipTim"] = _lin("#956660")
PAL["CollarTim"] = _lin("#f3ebde")


def _crop(top):
    # Work up from the cut edge. The short layer follows the skull above the
    # ear, while the longer layer rolls under at the blunt fringe. Rows stay close
    # enough that the flat quads don't sag into the head sphere (skin dots).
    segments = 80 if top else 48
    levels = ((0, .035, .09, .17, .26, .36, .46, .56, .66, .76, .86, .94)
              if top else (0, .05, .15, .25, .35, .45, .6, .75, .88))
    verts, faces = [], []
    for row, level in enumerate(levels):
        for i in range(segments):
            angle = 2 * math.pi * i / segments
            front = math.cos(angle)
            # Sculpt broad locks into the crown. The curved grooves bend to
            # one side as they approach the forehead.
            flow = angle - .38 * level + .38 * math.sin(math.pi * level)
            groove = (.5 + .5 * math.cos(10 * flow + 1.15 * math.sin(3 * flow))) ** 4
            if top:
                edge = .959 + .076 * max(0, front) ** 1.4
                edge += max(0, front) * (.023 * math.sin(angle) + .014 * groove)
                radius = .364 + .026 * math.sin(min(1, level / .12) * math.pi / 2)
                relief = .024 * math.sin(math.pi * level) * (1 - level) ** 1.5
                radius += .041 * level - relief * groove
            else:
                temple = math.exp(-((abs(math.atan2(math.sin(angle), front)) - 1.28) / .19) ** 2)
                edge = .86 + .216 * max(0, front) - .037 * temple + .053 * min(0, front)
                radius = .358 + .009 * min(1, level / .05)
            polar = math.acos((edge - .86) / .36) * (1 - level)
            width = radius * math.sin(polar)
            x = width * math.sin(angle) + (.033 * level ** 2 if top else 0)
            y = -width * front
            z = .86 + radius * math.cos(polar)
            verts.append((x, y, z))
            if row:
                below = (row - 1) * segments
                j = (i + 1) % segments
                faces.append((below + i, below + j, below + segments + j, below + segments + i))
    last = len(verts) - segments
    peak = len(verts)
    verts.append((.033, 0, 1.291) if top else (0, 0, 1.227))
    faces.extend((last + i, last + (i + 1) % segments, peak) for i in range(segments))
    name = "Rounded fringe" if top else "Clipped temples"
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    _finish(obj, "HairTim" if top else "TaperTim", True, name)


def _brow(side):
    brow = sphere(1, (0, 0, 0), "BrowTim", seg=16, rings=8)
    for vertex in brow.data.vertices:
        u, depth, v = vertex.co
        x = side * .125 + .075 * u
        z = .937 + .012 * (1 - u * u) + .014 * v * (1 - .42 * side * u)
        y = -math.sqrt(.36 ** 2 - x * x - (z - .86) ** 2)
        vertex.co = (x, y - .002 + .005 * depth, z)


def build():
    villager_base(hair=False, sprout=False)
    # outfit: jumper (the collar points are added below)
    hem()
    _crop(top=False)
    _crop(top=True)
    for side in (-1, 1):
        sphere(.055, (side * .347, -.013, .839), "Skin", scale=(.59, .68, 1), seg=12, rings=8)
        _brow(side)
        # The two ivory collar points fold down over the team-coloured jumper.
        collar = prism([(0, .504), (side * .064, .444), (side * .127, .486),
                        (side * .093, .53)], .014, (0, 0, 0), "CollarTim")
        for vertex in collar.data.vertices:
            x, y, z = vertex.co
            front = .225 * math.sqrt(max(0, 1 - (x / .25) ** 2 - ((z - .32) / .2625) ** 2))
            vertex.co.y = y - front - .007
    sphere(.034, (0, -.349, .787), "Skin", scale=(1, .77, .84), seg=12, rings=8)
    mouth = sphere(1, (0, 0, 0), "LipTim", seg=14, rings=6)
    for vertex in mouth.data.vertices:
        u, depth, v = vertex.co
        x = .055 * u
        z = .711 + .003 * (1 - u * u) + .006 * v
        y = -math.sqrt(.36 ** 2 - x * x - (z - .86) ** 2)
        vertex.co = (x, y - .002 + .005 * depth, z)
