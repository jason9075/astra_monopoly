"""Tim Cook in a black crew neck and fine titanium spectacles."""
from math import cos, exp, pi, sin, sqrt, tau

PAL["HairCook"] = _lin("#babdbf")
PAL["SilverCook"] = _lin("#c6c9ca")
PAL["BrowCook"] = _lin("#929395")
PAL["TitaniumCook"] = _lin("#77818a")
PAL["LensEdgeCook"] = _lin("#bbcbd0")
PAL["KnitCook"] = _lin("#25262a")
PAL["RibCook"] = _lin("#343539")
PAL["DenimCook"] = _lin("#3e4858")
PAL["SmileCook"] = _lin("#a36359")


def _stroke(name, points, radius, material):
    curve = bpy.data.curves.new(name, "CURVE")
    curve.dimensions = "3D"
    curve.resolution_u = 3
    curve.bevel_depth = radius
    curve.bevel_resolution = 1
    path = curve.splines.new("BEZIER")
    path.bezier_points.add(len(points) - 1)
    for knot, (x, y, z, width) in zip(path.bezier_points, points):
        knot.co = (x, y, z)
        knot.radius = width
        knot.handle_left_type = knot.handle_right_type = "AUTO"
    obj = bpy.data.objects.new(name, curve)
    bpy.context.collection.objects.link(obj)
    _finish(obj, material, False, name)


def _crop():
    # The top sweeps away from an off-centre part. At the temples the crop
    # follows the ears, then drops down to a short, close-fitting nape.
    sides, rows = 64, 12
    verts = [(-.118, .045, 1.223)]
    faces = []
    for row in range(1, rows + 2):
        t = min(row / rows, 1)
        for i in range(sides):
            a = tau * i / sides
            edge = 1.52 - .61 * cos(a) + .11 * sin(a) * max(0, cos(a))
            edge -= .19 * exp(-((cos(a) - .59) / .17)**2)
            edge += .10 * exp(-((cos(a) - .29) / .12)**2)
            polar = t * edge
            sweep = a + .76 * (1 - t)
            wave = (.5 + .5 * cos(15 * a + .62 * sin(2*a)))**2
            radius = .369 + .010 * wave * sin(pi * t)**.8
            if row > rows:
                radius = .347
            # Bend the comb lines towards the part while keeping the crop
            # close to the scalp, even at the crown.
            dx = sin(polar) * sin(sweep) - .34 * (1-t)**2
            dy = -sin(polar) * cos(sweep) + .13 * (1-t)**2
            dz = cos(polar)
            length = sqrt(dx*dx + dy*dy + dz*dz)
            verts.append((radius * dx/length, radius * dy/length,
                          .86 + radius * dz/length + .016 * (1-t)**2))
            k = 1 + (row-1) * sides + i
            n = 1 + (row-1) * sides + (i+1) % sides
            faces.append((0, k, n) if row == 1 else (k-sides, k, n, n-sides))
    mesh = bpy.data.meshes.new("Side-swept crop")
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(mesh.name, mesh)
    bpy.context.collection.objects.link(obj)
    _finish(obj, "HairCook", True, mesh.name)
    # A few silver facets follow the combed ridges across the part.
    mesh.materials.append(mat("SilverCook"))
    for face in mesh.polygons:
        row, strand = divmod(face.index, sides)
        if strand in (0, 3, 7, 53, 57, 60) and 2 <= row < 10 - strand % 3:
            face.material_index = 1


def _glasses():
    for side in (-1, 1):
        # Only the top carries a metal wire. A pale polished lens edge
        # completes the shallow rectangle without hiding the eyes.
        upper = [(.031, .865), (.043, .891), (.128, .898), (.218, .899), (.241, .886)]
        lower = [(.241, .886), (.231, .825), (.204, .803),
                 (.091, .797), (.051, .805), (.031, .865)]
        for outline, radius, material in ((upper, .0062, "TitaniumCook"),
                                          (lower, .0045, "LensEdgeCook")):
            _stroke("Spectacle rim", [(side*x, -.386 + .97*x*x, z, 1)
                                      for x, z in outline], radius, material)
        _stroke("Temple", [(side*.241, -.330, .886, 1), (side*.291, -.251, .888, 1),
                           (side*.351, -.119, .888, .95), (side*.366, .019, .857, .65)],
                .0065, "TitaniumCook")
    _stroke("Saddle bridge", [(-.032, -.385, .869, 1), (0, -.390, .881, 1),
                              (.032, -.385, .869, 1)], .006, "TitaniumCook")


def _face_y(x, z):
    return -sqrt(.36**2 - x*x - (z-.86)**2) - .002


def build():
    villager_base(hair=False, sprout=False)
    for obj in _built:
        part = obj.name.split(".")[0]
        if part == "Body":
            obj.data.materials[0] = mat("KnitCook")
            obj.data.materials.append(mat("Skin"))
            obj.data.materials.append(mat("DenimCook"))
            # Pull in the top edge of the knit to fit the crew-neck band.
            for vertex in obj.data.vertices:
                if .14 < vertex.co.z < .15:
                    vertex.co.x *= .87
                    vertex.co.y *= .87
                    vertex.co.z += .023
            obj.data.update()
            for face in obj.data.polygons:
                if face.center.z > .147:
                    face.material_index = 1
                elif face.center.z < -.145:
                    face.material_index = 2
        elif part in ("ArmL", "ArmR"):
            obj.data.materials[0] = mat("KnitCook")
            obj.data.materials.append(mat("Skin"))
            for face in obj.data.polygons:
                if face.center.z < -.046:
                    face.material_index = 1
    collar = torus(.176, .009, (0, 0, .498), "RibCook", seg=(32, 6))
    collar.scale.y = .90
    _crop()
    _glasses()
    for side in (-1, 1):
        sphere(.049, (side*.353, -.008, .842), "Skin", scale=(.67, .72, 1.12),
               seg=12, rings=7)
        sphere(.008, (side*.12-.008, -.365, .854), "Dot", seg=8, rings=4)
        brow = [(.048, .939, .4), (.106, .954, 1), (.159, .953, .86), (.200, .938, .16)]
        _stroke("Silver brow", [(side*x, _face_y(x, z), z, w) for x, z, w in brow],
                .012, "BrowCook")
    sphere(.032, (0, -.355, .803), "Skin", scale=(1, 1, 1.07), seg=12, rings=7)
    smile = [(-.086, .733, .20), (-.056, .714, .9), (0, .708, 1),
             (.056, .717, .85), (.092, .742, .15)]
    _stroke("Smile", [(x, _face_y(x, z), z, w) for x, z, w in smile], .0085, "SmileCook")
