"""Mei's short, side-swept shag and soft rosy smile."""

PAL["HairMei"] = _lin("#30292b")
PAL["BrowMei"] = _lin("#392d2c")
PAL["SmileMei"] = _lin("#bd545c")


def _crop():
    # Angles run from the nape through the viewer's left temple, across
    # the face, and back to the nape. Each entry gives the angle and height
    # of a notch, then the angle and height of the point following it.
    locks = (
        (-180, .760, -176, .706),
        (-162, .748, -155, .691),
        (-144, .766, -139, .712),
        (-125, .754, -119, .698),
        (-106, .782, -102, .712),
        ( -92, .802,  -87, .721),
        ( -77, .812,  -73, .738),
        ( -64, .868,  -61, .773),
        ( -53, .932,  -51, .850),
        ( -42, .983,  -39, .888),
        ( -28, .992,  -26, .860),
        ( -13, 1.017, -11, .900),
        (   2, 1.039,   4, .897),
        (  17, 1.071,  19, .948),
        (  29, 1.043,  37, .932),
        (  41, .995,   49, .861),
        (  53, .916,   60, .790),
        (  65, .851,   71, .735),
        (  76, .806,   82, .756),
        (  87, .823,   96, .722),
        ( 102, .779,  113, .704),
        ( 121, .758,  133, .694),
        ( 142, .754,  152, .709),
        ( 162, .751,  173, .698),
    )
    sections = []
    for i, (start, root_z, tip, tip_z) in enumerate(locks):
        end, next_z = locks[(i + 1) % len(locks)][:2]
        if end < start:
            end += 360

        # Sample steep changes in height as densely as wide changes in angle.
        # Keeping the exact point in the ring preserves the scissor-cut ends.
        edges = ((start, root_z, 0., tip, tip_z, 1.),
                 (tip, tip_z, 1., end, next_z, 0.))
        for a, za, crest_a, b, zb, crest_b in edges:
            steps = max(math.ceil((b - a) / 2), math.ceil(abs(zb - za) / .009))
            for step in range(steps):
                u = step / steps
                angle = math.radians(a + (b - a) * u)
                height = za + (zb - za) * u
                crest = crest_a + (crest_b - crest_a) * u
                sections.append((angle, height, crest))

    vertices = []
    faces = []
    rows = 52
    count = len(sections)
    head_z = .86
    lining = .386

    def layer(t, end, width):
        # A layer rises over a long slope and drops away just below its end.
        d = (t - end) / width
        return max(0., 1. + d) if d <= 0. else max(0., 1. - 3.5 * d)

    def shell(inner):
        pole = len(vertices)
        vertices.append((0., 0., head_z + (lining if inner else .432)))
        previous = None
        for row in range(1, rows + 1):
            t = row / rows
            ring = []
            for angle, height, crest in sections:
                edge_radius = .395 + .005 * crest
                hem = math.acos((height - head_z) / edge_radius)
                # Delay the serrations until the lower rows. The top follows
                # the comb direction without inheriting a dip at every bang.
                polar = 1.45 * t + (hem - 1.45) * t * t
                part = math.radians(23)
                sweep = .69 * math.sin(part - angle) + .25
                azimuth = angle + sweep * (1. - t)

                radius = lining
                if not inner:
                    # Stagger the ledges around the crown. Each ledge extends
                    # farther down at its crest, so its outline comes to a point.
                    upper_end = .29 + .051 * math.sin(3 * angle) + .105 * crest
                    lower_end = .57 + .063 * math.sin(5 * angle) + .135 * crest
                    upper = layer(t, upper_end, .19)
                    lower = layer(t, lower_end, .22)
                    ridge = crest ** 1.4
                    radius = (.395 + .037 * (1. - t) ** 1.3
                              + .005 * crest * t
                              + ridge * (.033 * upper + .027 * lower)
                              + .016 * ridge * math.sin(math.pi * t))

                horizontal = radius * math.sin(polar)
                ring.append(len(vertices))
                vertices.append((horizontal * math.sin(azimuth),
                                 -horizontal * math.cos(azimuth),
                                 head_z + radius * math.cos(polar)))

            for i, a in enumerate(ring):
                j = (i + 1) % count
                if previous is None:
                    patch = ((pole, a, ring[j]),)
                else:
                    patch = ((previous[i], a, ring[j]),
                             (previous[i], ring[j], previous[j]))
                for triangle in patch:
                    faces.append(triangle[::-1] if inner else triangle)
            previous = ring
        return previous

    outer = shell(False)
    inner = shell(True)
    # Close each tip locally. Both rims use exactly the same rays from the
    # head centre, so the underside follows the locks even at the deep notches.
    for i in range(count):
        j = (i + 1) % count
        faces.append((outer[i], inner[i], inner[j], outer[j]))

    mesh = bpy.data.meshes.new("Mei layered pixie")
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    hair = bpy.data.objects.new("Mei side-swept shag", mesh)
    bpy.context.collection.objects.link(hair)
    _finish(hair, "HairMei", True, None)


def _face_stroke(name, material, center_x, center_z, width, thickness, bend):
    # Bend a tapered oval along the cheek surface. Following the sphere keeps
    # the lifted corners of the smile and the outer brows visible in profile.
    stroke = sphere(1, (center_x, 0., center_z), material,
                    seg=24, rings=12, name=name)
    for vertex in stroke.data.vertices:
        u, depth, v = vertex.co
        x = width * u
        z = bend(u) + thickness * v
        skin_y = -math.sqrt(.36 ** 2 - (center_x + x) ** 2
                            - (center_z + z - .86) ** 2)
        vertex.co = (x, skin_y - .003 + .005 * depth, z)
    stroke.data.update()


def build():
    villager_base(hair=False, sprout=False)
    # outfit: sweater and a silver chain
    crew_neck()
    necklace()
    _crop()
    for side in (-1, 1):
        _face_stroke("Mei brow", "BrowMei", side * .124, .937, .051, .007,
                     lambda u, side=side: .014 * (1. - u * u) - side * .003 * u)
    _face_stroke("Mei smile", "SmileMei", 0., .711, .053, .0065,
                 lambda u: .016 * u * u + .0015 * u)
