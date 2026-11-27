"""Elon Musk in a plain black crew-neck tee, with a short brushed-back wave."""

from math import acos, cos, exp, pi, sin, sqrt, tau

PAL["HairElon"] = _lin("#39291f")
PAL["BrowElon"] = _lin("#594135")
PAL["TeeElon"] = _lin("#222327")
PAL["CollarElon"] = _lin("#303135")
PAL["DenimElon"] = _lin("#39404b")
PAL["SoleElon"] = _lin("#57575a")
PAL["SkinElon"] = _lin("#f3ccaf")
PAL["CheekElon"] = _lin("#e8b59d")
PAL["SmileElon"] = _lin("#965f52")


def _surface(name, vertices, faces, material):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    return _finish(obj, material, True, name)


def _hair():
    # From mid-forehead to nape: lift at the temples, then a little point
    # just ahead of the ear. The last ring turns under the hairline.
    border = [(0, 1.046), (.40, 1.067), (.72, 1.083), (.91, 1.042),
              (1.10, .986), (1.27, .873), (1.38, .862), (1.49, .932),
              (1.67, .933), (1.91, .842), (2.24, .794), (pi, .770)]
    crown = .393
    verts = [(-.032, .019, .86 + crown)]
    faces = []
    count, rows = 80, 12
    for row in range(1, rows + 2):
        t = min(row / rows, 1)
        for i in range(count):
            a = (i / count * tau + pi) % tau - pi
            for (a0, z0), (a1, z1) in zip(border, border[1:]):
                if abs(a) <= a1:
                    u = (abs(a) - a0) / (a1 - a0)
                    edge = z0 + (z1 - z0) * u*u*(3 - 2*u)
                    break
            edge += .012 * sin(3*a) * max(0, cos(a))
            polar = t * acos((edge - .86) / crown)
            # Twisted, broad ridges sweep up from the part into a low quiff.
            angle = a - 1.13 * (1-t)
            front = max(0, cos(angle))
            relief = (.004 + .013*front) * sin(pi*t*.91) * (.5 + .5*cos(13*a + .7*sin(3*a)))
            wave = sin(pi*t)**2 * exp(-((a - .02) / .88)**2)
            part = sin(pi*t) * exp(-((a - .73) / .12)**2)
            radius = .371 + relief + .039*wave - .007*part
            lift = .074*wave - .020*part
            if row > rows:
                radius -= .037
            verts.append((radius*sin(polar)*sin(angle) - .032*(1-t)**2,
                          -radius*sin(polar)*cos(angle) + .019*(1-t)**2,
                          .86 + crown*cos(polar) + lift + relief*cos(polar)))
            j = 1 + (row-1)*count + i
            k = 1 + (row-1)*count + (i+1) % count
            faces.append((0, j, k) if row == 1 else (j-count, j, k, k-count))
    _surface("Brushed-back crop", verts, faces, "HairElon")


def _jaw_width(z):
    return 1 + .19 * exp(-((z - .642) / .095)**2)


def _face_mark(name, profile, material):
    verts = []
    for x, z, half_width in profile:
        for height in (z + half_width, z - half_width):
            y = -sqrt(.36**2 - (x / _jaw_width(height))**2 - (height - .86)**2)
            verts.append((x, y - .002, height))
    faces = [(i, i+1, i+3, i+2) for i in range(0, len(verts)-2, 2)]
    _surface(name, verts, faces, material)


def build():
    villager_base(hair=False, sprout=False)
    for obj in _built:
        material = obj.data.materials[0].name
        if material == "Skin":
            obj.data.materials[0] = mat("SkinElon")
            for v in obj.data.vertices:
                v.co.x *= _jaw_width(.86 + v.co.z)
        elif material == "Cheek":
            obj.data.materials[0] = mat("CheekElon")
            obj.scale.z *= .67
            obj.rotation_euler.z = .58 if obj.location.x > 0 else -.58
            obj.rotation_euler.x = .26
            obj.location.y = -.291
            obj.scale.y *= .61
        elif material == "Eye":
            obj.scale.z *= .76
        elif material == "Shoe":
            obj.data.materials[0] = mat("TeeElon")
            obj.data.materials.append(mat("SoleElon"))
            for face in obj.data.polygons:
                face.material_index = int(face.center.z < -.044)
        elif material == "Body":
            obj.data.materials[0] = mat("TeeElon")
            is_arm = obj.name.startswith(("ArmL", "ArmR"))
            obj.data.materials.append(mat("SkinElon" if is_arm else "DenimElon"))
            hem = -.021 if is_arm else -.106
            for face in obj.data.polygons:
                face.material_index = int(face.center.z < hem)

    collar = torus(.169, .010, (0, -.008, .510), "CollarElon", rot=(.21, 0, 0), seg=(28, 6))
    collar.scale.y = .94
    _hair()
    for side in (-1, 1):
        sphere(.058, (side*.348, .002, .845), "SkinElon", scale=(.62, .69, 1), seg=12, rings=8)
        sphere(.008, (side*.12-.008, -.365, .851), "Dot", scale=(1, .5, 1), seg=8, rings=4)
        brow = [(.050, .923, .003), (.074, .929, .009), (.126, .939, .011),
                (.164, .940, .008), (.199, .929, .002)]
        _face_mark("Soft brow", sorted((side*x, z, w) for x, z, w in brow), "BrowElon")
    sphere(.039, (0, -.351, .794), "SkinElon", scale=(1.11, .86, .77), seg=12, rings=8)
    _face_mark("Lopsided smile", [(-.091, .718, .0015), (-.064, .707, .004),
                                  (-.025, .700, .005), (.019, .700, .0055),
                                  (.063, .710, .005), (.098, .729, .0015)], "SmileElon")
