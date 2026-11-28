"""Ray's tousled black hair, uneven swept fringe, and small smile."""

import math

PAL["HairRay"] = _lin("#302c31")
PAL["BrowRay"] = _lin("#282325")
PAL["LipRay"] = _lin("#392925")


def _crop():
    # Each lock starts at a notch. Angles run from the nape around the
    # viewer's left side, across the forehead, and back to the nape.
    # The two polar angles set the notch and tip heights independently.
    # Larger polar angles bring the cut closer to the eyebrow or ear.
    locks = (
        # azimuth, notch, tip, tip position within lock
        (-180, 102, 114, .36),
        (-163, 103, 118, .66),
        (-144, 100, 114, .30),
        (-129,  95, 108, .39),
        (-112,  82,  99, .69),
        ( -99,  76,  90, .32),
        ( -88,  73,  85, .57),
        ( -78,  77,  95, .66),
        ( -67,  68,  84, .22),
        ( -54,  61,  78, .19),
        ( -39,  58,  76, .20),
        ( -23,  52,  71, .16),
        (  -6,  46,  66, .17),
        (  12,  42,  58, .18),
        (  28,  44,  49, .31),
        (  40,  46,  53, .71),
        (  52,  51,  61, .73),
        (  64,  59,  75, .78),
        (  74,  72,  94, .37),
        (  84,  75,  85, .72),
        (  96,  77,  93, .64),
        ( 109,  83, 102, .33),
        ( 124,  93, 109, .72),
        ( 143,  99, 114, .40),
        ( 161, 101, 117, .68),
    )

    columns = []
    for index, (start, notch, tip, point) in enumerate(locks):
        end, next_notch = locks[(index + 1) % len(locks)][:2]
        if end < start:
            end += 360

        # Sample each edge separately so even a narrow, off-centre point
        # gets an actual vertex and a densely tessellated return edge.
        for sample in range(12):
            if sample < 6:
                ridge = sample / 6
                u = point * ridge
                hem = notch + (tip - notch) * ridge
            else:
                along = (sample - 6) / 6
                ridge = 1 - along
                u = point + (1 - point) * along
                hem = tip + (next_notch - tip) * along

            angle = math.radians(start + (end - start) * u)
            columns.append((angle, math.radians(hem), ridge))

    vertices = []
    faces = []
    rows = 48
    count = len(columns)
    inner_radius = .384

    def shell(inner):
        pole = len(vertices)
        vertices.append((0, 0, .86 + (inner_radius if inner else .435)))
        previous = None

        for row in range(1, rows + 1):
            t = row / rows
            ring = []
            for angle, hem, ridge in columns:
                # Keep the upper dome independent of fringe length. Across
                # the forehead the locks sweep left from a part on the right.
                polar = t * (1.05 + t * (hem - 1.05))
                sweep = (.27 * math.cos(angle) + .24 * math.cos(2 * angle)
                         + .08 * math.sin(3 * angle))
                azimuth = angle + (1 - t) * sweep

                radius = inner_radius
                if not inner:
                    # Two staggered tiers lift the silhouette. Each tuft
                    # broadens at its root and falls away sharply past its
                    # crest. Both tiers grow out of the same closed shell.
                    upper = .32 + .09 * math.sin(3 * angle + .6) + .10 * ridge
                    lower = .61 + .07 * math.cos(4 * angle) + .13 * ridge
                    lift = 0
                    for crest, height in ((upper, .050), (lower, .040)):
                        width = .18 if t < crest else .065
                        lift += height * max(0, 1 - abs(t - crest) / width)

                    radius = (.399 + .036 * (1 - t) ** 2
                              + .013 * t * ridge
                              + lift * ridge ** 1.4)

                horizontal = radius * math.sin(polar)
                ring.append(len(vertices))
                vertices.append((horizontal * math.sin(azimuth),
                                 -horizontal * math.cos(azimuth),
                                 .86 + radius * math.cos(polar)))

            for i, vertex in enumerate(ring):
                j = (i + 1) % count
                if previous is None:
                    patch = ((pole, vertex, ring[j]),)
                else:
                    patch = ((previous[i], vertex, ring[j]),
                             (previous[i], ring[j], previous[j]))
                for triangle in patch:
                    faces.append(triangle[::-1] if inner else triangle)
            previous = ring
        return previous

    outer = shell(False)
    inner = shell(True)
    for i in range(count):
        j = (i + 1) % count
        # Close the hem radially, including the steep edges of each bang.
        faces.extend(((outer[i], inner[i], inner[j]),
                      (outer[i], inner[j], outer[j])))

    mesh = bpy.data.meshes.new("Ray tousled crop")
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    hair = bpy.data.objects.new(mesh.name, mesh)
    bpy.context.collection.objects.link(hair)
    _finish(hair, "HairRay", True, mesh.name)


def _face_mark(x, z, width, height, material, arch=0, taper=0):
    # Follow the round face so the smile and brow tips sit against the skin.
    mark = sphere(1, (0, 0, 0), material, seg=24, rings=10)
    for vertex in mark.data.vertices:
        u, depth, v = vertex.co
        px = x + width * u
        pz = z + arch * (1 - u * u) + height * v * (1 - taper * u)
        surface_y = -math.sqrt(.36 ** 2 - px ** 2 - (pz - .86) ** 2)
        vertex.co = (px, surface_y - .002 + .006 * depth, pz)
    mark.data.update()


def build():
    villager_base(hair=False, sprout=False)
    # outfit: hoodie
    hoodie()
    _crop()
    for side in (-1, 1):
        sphere(.054, (side * .346, -.008, .835), "Skin",
               scale=(.55, .64, 1), seg=16, rings=10)
        _face_mark(side * .127, .934, .067, .010, "BrowRay",
                   arch=.020, taper=side * .22)

    _face_mark(0, .722, .056, .0055, "LipRay", arch=-.016)
