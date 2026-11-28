"""Vera's deep side part, long chestnut waves, pearl earrings and small smile."""
from math import cos, exp, pi, sin, sqrt

PAL["HairVera"] = _lin("#4a2f22")
PAL["CaramelVera"] = _lin("#8a5a3a")
PAL["BrowVera"] = _lin("#483128")
PAL["LipsVera"] = _lin("#bd6265")
PAL["PearlVera"] = _lin("#fff4e3")


def _ease(lo, hi, value):
    t = min(1.0, max(0.0, (value - lo) / (hi - lo)))
    return t * t * (3.0 - 2.0 * t)


def _long_hair():
    columns = 192
    rows = 76
    vertices = []
    faces = []
    caramel_faces = []

    def vertex(point):
        vertices.append(point)
        return len(vertices) - 1

    def face(indices, caramel=False):
        if caramel:
            caramel_faces.append(len(faces))
        faces.append(indices)

    def shell(inner):
        # Both shells have their own pole. The inner scalp radius leaves
        # 0.022 beyond the head, including room for the chords between samples.
        pole_radius = .382 if inner else .412
        pole = vertex((0.0, 0.0, .86 + pole_radius))
        previous = None

        for row in range(1, rows + 1):
            t = row / rows
            ring = []
            for col in range(columns):
                a = -pi + 2 * pi * col / columns
                # The high point is above the left brow. The broad right
                # section descends gradually, the narrow left section faster.
                distance = abs((a + .42 + pi) % (2 * pi) - pi)
                temple = 1.84 if a >= -.42 else 1.05
                hairline = .74 + (pi / 2 - .74) * _ease(
                    0.0, temple, distance
                )
                fall = _ease(1.42, 1.88, abs(a))
                # One long meridian runs over the crown and down the curtain.
                # Its tangent is vertical where the sphere meets the lengths.
                phase = 9 * a + .62 * sin(3 * a) + .35
                tip = (.5 + .5 * cos(phase)) ** 2
                length = fall * (.505 + .052 * tip + .009 * sin(4 * a))
                travel = t * (.40 * hairline + length)
                polar = min(travel / .40, hairline)
                drop = max(0.0, travel - .40 * hairline)
                wave_t = drop / .55

                # Combed ridges bend across the larger side of the forehead.
                # The off-centre groove is modelled in the same closed scalp.
                sweep = .58 * sin(2 * polar) * (1 - fall)
                azimuth = a + sweep
                part = exp(-((distance / .115) ** 2))
                ridge = cos(phase - .85 * sin(2 * polar) + 2.8 * wave_t)
                volume = sin(polar) * (
                    .010 * ridge - .019 * part
                    + .021 * exp(-((distance - .35) / .28) ** 2)
                )
                radius = .382 if inner else .412 + volume

                # Shift the entire shell through the waves so its lining
                # follows the same S bends. The shoulder-level arc stays wide
                # and the side locks turn back behind the ears.
                envelope = _ease(0.0, .22, wave_t)
                wave = envelope * (
                    .035 * sin(2.45 * pi * wave_t + .70 * sin(3 * a))
                    + .011 * ridge
                )
                azimuth += sin(a) * .18 * _ease(0.0, .65, wave_t)
                horizontal = radius * sin(polar) + wave
                x = horizontal * sin(azimuth)
                y = -horizontal * cos(azimuth) + .034 * envelope
                z = .86 + radius * cos(polar) - drop
                ring.append(vertex((x, y, z)))

            for col, current in enumerate(ring):
                nxt = (col + 1) % columns
                if previous is None:
                    triangle = (pole, current, ring[nxt])
                    face(triangle[::-1] if inner else triangle)
                    continue

                # Vary the colour boundary along the waves so the caramel
                # rises farther on some locks than on their neighbours.
                angle = -pi + 2 * pi * (col + .5) / columns
                colour_z = .58 + .048 * cos(9 * angle + .62 * sin(3 * angle))
                for triangle in (
                    (previous[col], current, ring[nxt]),
                    (previous[col], ring[nxt], previous[nxt]),
                ):
                    mean_z = sum(vertices[i][2] for i in triangle) / 3
                    face(triangle[::-1] if inner else triangle, mean_z < colour_z)
            previous = ring
        return previous

    outer = shell(False)
    inner = shell(True)
    for col in range(columns):
        nxt = (col + 1) % columns
        face((outer[col], inner[col], inner[nxt], outer[nxt]),
             vertices[outer[col]][2] < .58)

    mesh = bpy.data.meshes.new("Vera swept waves")
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    hair = bpy.data.objects.new(mesh.name, mesh)
    bpy.context.collection.objects.link(hair)
    _finish(hair, "HairVera", True, None)
    mesh.materials.append(mat("CaramelVera"))
    for index in caramel_faces:
        mesh.polygons[index].material_index = 1


def _face_mark(name, material, x, z, width, height, bend, taper=0.0):
    mark = sphere(1, (0, 0, 0), material, seg=24, rings=10, name=name)
    for vertex in mark.data.vertices:
        u, v, w = vertex.co
        px = x + width * u
        pz = z + bend * (1 - u * u) + w * height * (1 - taper * u)
        py = -sqrt(.36 ** 2 - px * px - (pz - .86) ** 2) - .003
        vertex.co = (px, py + .006 * v, pz)
    mark.data.update()


def build():
    villager_base(hair=False, sprout=False)
    # outfit: black blazer over a team-coloured top
    open_jacket()
    necklace("Gold")
    _long_hair()
    for side in (-1, 1):
        sphere(1, (side * .337, -.105, .806), "Skin",
               scale=(.046, .039, .062), seg=16, rings=10)
        sphere(.015, (side * .357, -.137, .775), "PearlVera",
               seg=16, rings=10, name="Pearl stud")
        _face_mark("Soft arch", "BrowVera", side * .13, .932,
                   .069, .009, .020, side * .32)
    _face_mark("Small smile", "LipsVera", 0, .712, .054, .0065, -.017)
