"""Ching's open forehead, swept dark hair and small silver earrings."""
from math import cos, pi, sin, sqrt

PAL["HairChing"] = _lin("#4f3427")
PAL["ChestnutChing"] = _lin("#65412f")
PAL["BrowChing"] = _lin("#50403b")
PAL["SilverChing"] = _lin("#d6cdbe")
PAL["LipChing"] = _lin("#a96469")


def _swept_hair(side):
    # Each column follows the fall of the hair from the part to the hem.
    # Both halves meet on a line just right of centre, curving towards the nape.
    columns = 24
    rows = [(i / 8, 0) for i in range(9)]
    rows += [(1, drop) for drop in (.16, .38, .62, .82, .95, 1)]
    vertices, faces = [], []
    for row, (sweep, drop) in enumerate(rows):
        for col in range(columns + 1):
            u = col / columns
            root_angle = -.80 + 1.96 * u
            part = .11 * cos(root_angle)
            root = (part, sin(root_angle), sqrt(cos(root_angle)**2 - part**2))
            temple = 1.16 if side > 0 else 1.24
            azimuth = temple + (pi - temple) * u
            end = (side * sin(azimuth), -cos(azimuth), 0)
            x, y, z = [(1 - sweep) * a + sweep * b for a, b in zip(root, end)]
            norm = sqrt(x*x + y*y + z*z)

            # Broad combed ridges follow the sweep and loosen towards the ends.
            fade = sin(pi*u)**.5
            ridge = fade * cos(9*pi*u + .75*sin(3*pi*u) + .85*drop)
            lift = sin(pi*sweep) * (.037 if side < 0 else .025) * (1-u)
            radius = .381 + lift + .015*ridge*sin(pi*sweep/2)
            x, y, z = (radius*v/norm for v in (x, y, z))
            # The hair skims behind the ears, then fans out over the shoulders.
            flare = .036 * drop**2 - .040 * sin(pi*drop)
            x += side * sin(azimuth) * flare
            y += .091 * drop + .070 * sin(pi*drop) * (1-u)**2
            hem = .53 + .032*ridge + .045*u - .032*(1-u)**3
            z += .865 - drop*hem
            z += .051 * sin(pi*sweep) * (1-u)**2
            vertices.append((x, y, z))
            if row and col:
                i = len(vertices) - 1
                face = (i-columns-2, i-1, i, i-columns-1)
                faces.append(face if side == 1 else face[::-1])

    mesh = bpy.data.meshes.new("Ching swept hair")
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    panel = bpy.data.objects.new(mesh.name, mesh)
    bpy.context.collection.objects.link(panel)
    _finish(panel, "HairChing", True, None)
    mesh.materials.append(mat("ChestnutChing"))
    for face in mesh.polygons:
        if face.index % columns in (3, 9, 16, 21):
            face.material_index = 1
    edge = panel.modifiers.new("Rounded hairline and tips", "SOLIDIFY")
    edge.thickness = .021


def _face_detail(material, center_x, center_z, width, height, arch, taper=0):
    detail = sphere(1, (0, 0, 0), material, seg=16, rings=8)
    for vertex in detail.data.vertices:
        u, v, w = vertex.co
        x = center_x + u*width
        z = center_z + arch*(1-u*u) + w*height*(1-taper*u)
        y = -sqrt(.36**2 - x*x - (z-.86)**2)
        vertex.co = (x, y - .002 + .009*v, z)


def build():
    villager_base(hair=False, sprout=False)
    # outfit: polo
    polo_collar()
    for side in (-1, 1):
        _swept_hair(side)
        _face_detail("BrowChing", side*.126, .938, .078, .012, .018, side*.55)
        sphere(1, (side*.329, -.125, .810), "Skin",
               scale=(.040, .035, .057), seg=12, rings=8)
        torus(.016, .005, (side*.347, -.150, .768), "SilverChing",
              rot=(pi/2, 0, side*.65), seg=(16, 6))
    _face_detail("LipChing", 0, .704, .052, .006, -.011)  # negative arch: corners up
