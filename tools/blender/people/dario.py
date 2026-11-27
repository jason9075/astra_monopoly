"""Dario Amodei with tousled curls, round spectacles and a navy pullover."""
from math import cos, pi, sin, sqrt, tau
from random import Random

from mathutils import Vector

PAL["HairDario"] = _lin("#402c23")
PAL["CurlDario"] = _lin("#50392d")
PAL["FrameDario"] = _lin("#302a2a")
PAL["SweaterDario"] = _lin("#293e5c")
PAL["RibDario"] = _lin("#354d68")
PAL["DenimDario"] = _lin("#424550")
PAL["SmileDario"] = _lin("#975e53")


def _mesh(name, vertices, faces, material):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    return _finish(obj, material, True, name)


def _curls():
    rng = Random(16)

    def hairline(a):
        return 1.59 - .58*cos(a) + .063*sin(3*a) + .033*cos(9*a)

    # A fitted scalp joins the locks at the crown and behind the ears.
    vertices, faces = [(0, .015, 1.265)], []
    sides, rows = 36, 8
    for j in range(1, rows + 2):
        for i in range(sides):
            a = tau*i/sides
            p = hairline(a)*min(j/rows, 1)
            r = .379 if j <= rows else .335
            vertices.append((r*sin(p)*sin(a), .015-r*sin(p)*cos(a),
                             .86 + 1.07*r*cos(p)))
            k = 1 + (j-1)*sides + i
            n = 1 + (j-1)*sides + (i+1) % sides
            faces.append((0, k, n) if j == 1 else (k-sides, k, n, n-sides))
    _mesh("Scalp", vertices, faces, "HairDario")

    # Each lock bends into a tapered hook on the tangent plane of the scalp.
    # Stagger the rows so the fringe breaks into uneven curls at the temples.
    for row, (count, latitude) in enumerate(((4, .15), (9, .39), (14, .67), (17, .93))):
        for i in range(count):
            a = tau*(i + row*.37 + rng.uniform(-.17, .17))/count
            p = hairline(a)*(latitude + rng.uniform(-.035, .035))
            normal = Vector((sin(p)*sin(a), -sin(p)*cos(a), cos(p)))
            across = Vector((cos(a), sin(a), 0))
            down = across.cross(normal)
            centre = Vector((.377*normal.x, .015+.377*normal.y, .86+.404*normal.z))
            tilt = rng.uniform(-.75, .75)
            u, v = across*cos(tilt)+down*sin(tilt), down*cos(tilt)-across*sin(tilt)
            size = rng.uniform(.090, .114)
            vertices, faces = [], []
            for j in range(7):
                t = j/6
                bend = -1.38 + 2.65*t
                spine = centre + size*(sin(bend)*u + (.65-cos(bend))*v)
                spine -= normal*(.027*(2*t-1)**2)
                if j in (0, 6):
                    vertices.append(spine)
                    continue
                width = size*(.76*sin(pi*t)**.56)*(1.18-.34*t)
                sideways = -sin(bend)*u + cos(bend)*v
                for k in range(6):
                    phase = tau*k/6
                    vertices.append(spine + width*(cos(phase)*sideways + .88*sin(phase)*normal))
                    b = 1+(j-1)*6+k
                    c = 1+(j-1)*6+(k+1) % 6
                    faces.append((0, b, c) if j == 1 else (b-6, b, c, c-6))
            tip = len(vertices)-1
            for k in range(6):
                faces.append((tip-6+k, tip, tip-6+(k+1) % 6))
            _mesh("Curl", vertices, faces, "CurlDario" if i % 4 == 1 else "HairDario")


def _stroke(name, points, radius, material):
    curve = bpy.data.curves.new(name, "CURVE")
    curve.dimensions = "3D"
    curve.resolution_u = 3
    curve.bevel_depth = radius
    curve.bevel_resolution = 0
    spline = curve.splines.new("BEZIER")
    spline.bezier_points.add(len(points)-1)
    for knot, (x, y, z, width) in zip(spline.bezier_points, points):
        knot.co = (x, y, z)
        knot.radius = width
        knot.handle_left_type = knot.handle_right_type = "AUTO"
    obj = bpy.data.objects.new(name, curve)
    bpy.context.collection.objects.link(obj)
    spline.use_smooth = True
    _finish(obj, material, False, name)


def build():
    villager_base(hair=False, sprout=False)
    for obj in _built:
        part = obj.name.split(".")[0]
        if part in ("Body", "ArmL", "ArmR"):
            torso = part == "Body"
            obj.data.materials[0] = mat("SweaterDario")
            obj.data.materials.append(mat("DenimDario" if torso else "Skin"))
            obj.data.materials.append(mat("RibDario"))
            for face in obj.data.polygons:
                z = face.center.z
                if z < (-.123 if torso else -.052):
                    face.material_index = 1
                elif z < (-.083 if torso else -.031):
                    face.material_index = 2

    collar = torus(.16, .009, (0, 0, .32), "RibDario", seg=(24, 6))
    for vertex in collar.data.vertices:
        x, y, z = vertex.co
        radius = sqrt(x*x+y*y)
        neck = .16-.041*y/radius
        band = (neck+radius-.16)/radius
        vertex.co = (x*band, .9*y*band, .2625*sqrt(1-(neck/.25)**2)+z)
    _curls()

    for side in (-1, 1):
        sphere(.054, (side*.349, -.015, .847), "Skin", scale=(.68, .78, 1.12),
               seg=10, rings=6)
        torus(.094, .011, (side*.123, -.366, .848), "FrameDario",
              rot=(pi/2, 0, side*.26), seg=(24, 6))
        _stroke("Temple", [(side*.212, -.343, .858, 1), (side*.28, -.246, .872, 1),
                          (side*.35, -.104, .881, .92), (side*.364, .007, .852, .66)],
                .009, "FrameDario")
        sphere(.008, (side*.12-.008, -.365, .854), "Dot", seg=8, rings=4)
        brow = [(.060, .954, .30), (.112, .967, 1), (.159, .963, .80), (.192, .948, .20)]
        _stroke("Brow", [(side*x, -sqrt(.36**2-x*x-(z-.86)**2), z, w)
                         for x, z, w in brow], .012, "HairDario")
    _stroke("Bridge", [(-.034, -.389, .865, 1), (0, -.39, .877, 1),
                       (.034, -.389, .865, 1)], .009, "FrameDario")
    sphere(.037, (0, -.353, .802), "Skin", scale=(.94, 1.12, 1.05), seg=10, rings=6)
    smile = [(-.079, .732, .18), (-.045, .714, .85), (0, .709, 1),
             (.045, .716, .85), (.081, .739, .18)]
    _stroke("Smile", [(x, -sqrt(.36**2-x*x-(z-.86)**2)-.003, z, w)
                      for x, z, w in smile], .008, "SmileDario")
