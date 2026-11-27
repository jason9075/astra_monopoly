"""Li's swept-back quiff, clipped temples and softly arched brows."""

from math import acos, cos, exp, pi, sin, sqrt

PAL["HairLi"] = _lin("#28272b")
PAL["TaperLi"] = _lin("#494448")
PAL["BrowLi"] = _lin("#433732")
PAL["LipLi"] = _lin("#ac746d")


def clipped_sides():
    # In profile the clipper line drops at the temple, clears the ear,
    # then descends again towards the nape.
    outline = ((0, 1.164), (36, 1.153), (55, 1.096), (63, 1.008),
               (72, .878), (79, .871), (87, .913), (101, .902),
               (121, .827), (150, .789), (180, .778))
    sides = 64
    vertices, faces = [], []
    for i in range(sides):
        azimuth = 2 * pi * i / sides
        degrees = min(i, sides - i) * 360 / sides
        for (a, za), (b, zb) in zip(outline, outline[1:]):
            if degrees <= b:
                edge = za + (zb - za) * (degrees - a) / (b - a)
                break
        angle = acos((edge - .86) / .36)
        for t, radius in ((1, .349), (1, .363), (.95, .366), (.72, .368),
                          (.46, .368), (.22, .368)):
            x = radius * sin(t * angle) * sin(azimuth)
            y = -radius * sin(t * angle) * cos(azimuth)
            vertices.append((x, y, .86 + radius * cos(t * angle)))
        col = i * 6
        nxt = ((i + 1) % sides) * 6
        for j in range(5):
            faces.append((col + j, nxt + j, nxt + j + 1, col + j + 1))
    faces.append(tuple(range(5, sides * 6, 6)))
    mesh = bpy.data.meshes.new("Clipper taper")
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(mesh.name, mesh)
    bpy.context.collection.objects.link(obj)
    _finish(obj, "TaperLi", True, mesh.name)


def swept_top():
    # Cross-sections run from temple to temple. Curving the comb grooves
    # back into the part makes the lifted forelock read from above as well.
    across, along = 44, 29
    vertices, faces = [], []
    for j in range(along + 1):
        t = j / along
        for i in range(across + 1):
            u = i / across
            a = -1.18 + 2.19 * u
            front = .68 + .32 * u + .08 * sin(pi * u)
            b = front + (2.78 - front) * t
            nx, ny, nz = sin(a), -cos(a) * cos(b), cos(a) * sin(b)
            part = .67 - .19 * t
            long_side = 1 / (1 + exp(15 * (a - part)))
            forelock = exp(-((b - 1.02) / .94) ** 2)
            lift = (.025 + .074 * forelock) * long_side
            lift *= .64 + .36 * cos(a)
            phase = 17 * (b - .40 * a + .23 * a * a)
            fluting = .020 * (.5 + .5 * cos(phase)) * long_side
            groove = .013 * exp(-((a - part) / .071) ** 2)
            bevel = min(1, 10 * u, 10 * (1 - u), 9 * t, 12 * (1 - t))
            radius = .354 + (.026 + lift + fluting - groove) * sin(bevel * pi / 2)
            vertices.append((radius * nx - .024 * bevel * long_side * forelock,
                             radius * ny, .86 + radius * nz))
            if i and j:
                n = len(vertices) - 1
                faces.append((n - across - 2, n - across - 1, n, n - 1))
    mesh = bpy.data.meshes.new("Combed quiff")
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(mesh.name, mesh)
    bpy.context.collection.objects.link(obj)
    _finish(obj, "HairLi", True, mesh.name)


def face_mark(name, x, z, width, height, material, side=0, arch=0):
    mark = sphere(1, (0, 0, 0), material, seg=16, rings=8, name=name)
    for vertex in mark.data.vertices:
        u, depth, v = vertex.co
        px = x + u * width
        pz = z + arch * (1 - u*u) + v * height * (1 - .45 * side * u)
        surface = -sqrt(.36 ** 2 - px ** 2 - (pz - .86) ** 2)
        vertex.co = (px, surface - .002 + .006 * depth, pz)


def build():
    villager_base(hair=False, sprout=False)
    clipped_sides()
    swept_top()
    for side in (-1, 1):
        sphere(.052, (side * .351, -.014, .842), "Skin",
               scale=(.55, .73, 1), seg=12, rings=7)
        face_mark("Tapered brow", side * .123, .932, .084, .014,
                  "BrowLi", side=side, arch=.013)
    sphere(.036, (0, -.349, .790), "Skin", scale=(1.06, .85, .88), seg=12, rings=8)
    face_mark("Closed lips", 0, .702, .062, .008, "LipLi", arch=.003)
