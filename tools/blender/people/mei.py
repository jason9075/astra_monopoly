"""Mei's short, side-parted crop and quiet smile."""

PAL["HairMei"] = _lin("#292322")
PAL["BrowMei"] = _lin("#4a3832")
PAL["SmileMei"] = _lin("#a45f66")


def _crop():
    # Trace the cut from the nape around the left temple, across the forehead
    # and back. Each group of samples describes one tapered lock.
    hem = [
        (-180, .692), (-154, .685), (-139, .713), (-122, .677),
        (-108, .709), (-94, .678), (-83, .702), (-74, .727),
        (-66, .690), (-57, .792), (-51, .846), (-47, .819),
        (-40, .913), (-31, .939), (-28, .927), (-19, .976),
        (-13, .981), (-10, .962), (-4, 1.002), (3, 1.041),
        (6, 1.055), (9, .949), (12, .975), (14, 1.044),
        (20, .992), (25, .974), (28, .990), (37, .941),
        (43, .904), (46, .921), (55, .834), (64, .733),
        (70, .707), (75, .738), (84, .711), (93, .683),
        (103, .714), (117, .682), (130, .702), (147, .675),
        (163, .703), (180, .692),
    ]
    vertices = [(.073, .006, 1.282)]
    faces = []
    rows = 9
    count = len(hem) - 1
    for row in range(1, rows + 1):
        t = row / rows
        for degrees, height in hem[:-1]:
            end = math.radians(degrees)
            # Keep the serrated hem local to the ends, so one long bang
            # doesn't pull a crease all the way up to the part.
            end_latitude = math.acos((height - .866) / .416)
            latitude = 1.6 * t + (end_latitude - 1.6) * t ** 2
            # The larger section sweeps left from the part. Shallow fluting
            # follows that sweep and merges into a single rounded crown.
            sweep = math.sin(math.radians(12) - end)
            angle = end + .65 * sweep * (1 - t)
            flute = .006 * math.cos(13 * end + .7 * math.sin(3 * end))
            radius = math.sin(latitude) * (.391 + flute * t)
            vertices.append((
                .073 * (1 - t) ** 2 + radius * math.sin(angle),
                .006 - radius * math.cos(angle),
                .866 + .416 * math.cos(latitude),
            ))
        start = 1 + (row - 1) * count
        for i in range(count):
            a, b = start + i, start + (i + 1) % count
            faces.append((0, a, b) if row == 1 else (a - count, a, b, b - count))

    # Turn the tips inward against the head for a finished edge in profile.
    outer = len(vertices) - count
    inner = len(vertices)
    for i in range(count):
        x, y, z = vertices[outer + i]
        vertices.append((x * .88, y * .88, z + .012))
        j = (i + 1) % count
        faces.append((outer + i, inner + i, inner + j, outer + j))

    mesh = bpy.data.meshes.new("Mei crop")
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    hair = bpy.data.objects.new("Side-parted crop", mesh)
    bpy.context.collection.objects.link(hair)
    _finish(hair, "HairMei", True, None)
    rounding = hair.modifiers.new("Soften cut ends", "SUBSURF")
    rounding.levels = 1
    rounding.render_levels = 1


def build():
    villager_base(hair=False, sprout=False)
    _crop()
    for side in (-1, 1):
        brow = sphere(1, (side * .125, -.330, .931), "BrowMei",
                      scale=(.058, .010, .010), seg=12, rings=6)
        brow.rotation_euler.z = side * .35
        for v in brow.data.vertices:
            v.co.z += .40 * (1 - v.co.x ** 2)

    smile = sphere(1, (0, -.321, .695), "SmileMei",
                   scale=(.063, .010, .009), seg=16, rings=8)
    for v in smile.data.vertices:
        v.co.z += 1.18 * v.co.x ** 2 + .14 * v.co.x
