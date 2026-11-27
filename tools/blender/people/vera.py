"""Vera's long side part, softly arched brows and little gold studs."""
from math import cos, pi, sin, sqrt

PAL["HairVera"] = _lin("#30231f")
PAL["ChestnutVera"] = _lin("#413029")
PAL["BrowVera"] = _lin("#51403a")
PAL["LipsVera"] = _lin("#b05f77")
PAL["StudVera"] = _lin("#edc887")


def _hair_panel(side):
    # Each panel starts on the same curved part. The broader panel sweeps right
    # across the forehead, then both tuck behind the ears and fall past the shoulders.
    columns = 24
    vertices, faces = [], []
    rows = [(i / 8, 0) for i in range(9)]
    rows += [(1, t) for t in (.26, .56, .80, .97, 1)]
    for row, (sweep, length) in enumerate(rows):
        for col in range(columns + 1):
            u = col / columns
            arc = -.80 + 1.62 * u
            angle = (1.29 if side == 1 else 1.42) * (1 - u) + pi * u
            # A rounded ridge on either side of the part; shallow grooves open
            # into broader, loosely waving sections down the length.
            root = (-.30 * cos(arc), sin(arc), sqrt(1 - .30**2) * cos(arc))
            end = (side * sin(angle), -cos(angle), 0)
            x, y, z = [a * (1 - sweep) + b * sweep for a, b in zip(root, end)]
            norm = sqrt(x*x + y*y + z*z)
            wave = sin(pi * u) * sin(12 * pi * u + .8 * sin(3 * pi * u) + 3 * length)
            lift = sin(pi * sweep) * (1.2 if side == 1 else .68)
            radius = .383 + .021 * lift + .010 * wave * sweep
            x, y, z = x * radius / norm, y * radius / norm, z * radius / norm
            # Curl the shoulder-length tips out and forward, staggering their hem.
            x += side * sin(angle) * length * (.020 + .032 * sin(2 * pi * length))
            x -= side * sin(angle) * .012 * max(0, (length - .97) / .03)
            y += length * (.065 * cos(angle) - .10 * (1 - u)**3)
            z += .866 + .014 * cos(arc) * (1 - sweep)
            z += .037 * sin(pi * sweep) * (1 - u)**2
            z -= length * (.53 + .050 * sin(7 * pi * u + side) * sin(pi * u)
                           + .023 * (1 - u))
            vertices.append((x, y, z))
            if row and col:
                i = len(vertices) - 1
                face = (i - columns - 2, i - 1, i, i - columns - 1)
                faces.append(face if side == 1 else face[::-1])

    mesh = bpy.data.meshes.new("Swept locks")
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    panel = bpy.data.objects.new(mesh.name, mesh)
    bpy.context.collection.objects.link(panel)
    _finish(panel, "HairVera", True, None)
    mesh.materials.append(mat("ChestnutVera"))
    highlights = (2, 7, 8, 13, 19) if side == 1 else (4, 10, 16, 17, 22)
    for face in mesh.polygons:
        face.material_index = int(face.index % columns in highlights)
    edge = panel.modifiers.new("Hairline and hem thickness", "SOLIDIFY")
    edge.thickness = .028


def _face_mark(name, material, x, z, width, height, bend, taper=0):
    mark = sphere(1, (0, 0, 0), material, seg=16, rings=8, name=name)
    for vertex in mark.data.vertices:
        u, v, w = vertex.co
        px = x + width * u
        pz = z + bend * (1 - u*u) + w * height * (1 - taper * u)
        py = -sqrt(.36**2 - px*px - (pz - .86)**2) - .002
        vertex.co = (px, py + .009 * v, pz)


def build():
    villager_base(hair=False, sprout=False)
    for side in (-1, 1):
        _hair_panel(side)
        sphere(1, (side*.337, -.105, .806), "Skin",
               scale=(.046, .039, .062), seg=12, rings=8)
        sphere(.016, (side*.358, -.132, .775), "StudVera", seg=10, rings=6)
        _face_mark("Tapered arch", "BrowVera", side*.13, .928,
                   .072, .012, .020, side*.44)
    _face_mark("Rose smile", "LipsVera", 0, .692, .059, .011, -.006)
