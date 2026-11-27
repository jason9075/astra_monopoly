"""Gary's brushed-up crop and fine silver spectacles."""

from math import acos, copysign, cos, exp, pi, radians, sin, sqrt

PAL["HairGary"] = _lin("#1b2024")
PAL["CropGary"] = _lin("#373b3e")
PAL["BrowGary"] = _lin("#443a34")
PAL["SilverGary"] = _lin("#a3a9ab")
PAL["SmileGary"] = _lin("#91645e")


def _crop():
    # The clipped sides follow the skull, dipping just ahead of each ear.
    hairline = [(0, 1.095), (28, 1.093), (49, 1.071), (63, 1.027),
                (76, .905), (84, .89), (94, .925), (111, .902),
                (135, .829), (158, .789), (180, .783)]
    sides, rows = 96, 14
    verts = []
    faces = []
    for row in range(rows + 2):
        for i in range(sides if row else 1):
            deg = 360 * i / sides - 180
            for (a, za), (b, zb) in zip(hairline, hairline[1:]):
                if abs(deg) <= b:
                    edge = za + (zb - za) * (abs(deg) - a) / (b - a)
                    break
            angle = radians(deg)
            # Reserve the outer two rings for the close-cut band. Its edge
            # climbs to the part at the right temple and fades at the forehead.
            band = .006 + .24*(1 - cos(angle))/2 + .31*exp(-((deg-70)/31)**2)
            if row <= rows - 2:
                t = (1-band)*row/(rows-2)
            else:
                t = 1 - band*(rows-min(row, rows))/2
            polar = t * acos((edge - .86) / .37)
            nx, ny, nz = sin(polar)*sin(angle), -sin(polar)*cos(angle), cos(polar)
            # Sculpt outwards along the skull normal. The lifted front lock
            # carries most of the volume and rolls sharply into the short side.
            quiff = exp(-((nx+.42)/.86)**4 - ((ny+.37)/.80)**4)
            part = 1 / (1 + exp(23*(nx - .51 - .12*ny)))
            lift = max(0, nz)**1.6 * min(1, (1-t)*6) * quiff * part
            flow = ny - .27*nx + .47*nx*nx
            groove = (.5 + .5*cos(23*flow + 1.3*nz)) ** 2
            radius = .369 + lift*(.096 + .023*groove)
            if row > rows:
                radius -= .026  # turn the edge under the scalp
            x = radius*nx - .045*lift
            y = radius*ny
            z = .86 + radius*nz
            verts.append((x, y, z))
            if not row:
                continue
            j = 1 + (row - 1)*sides + i
            k = 1 + (row - 1)*sides + (i + 1) % sides
            faces.append((0, j, k) if row == 1 else (j-sides, j, k, k-sides))
    mesh = bpy.data.meshes.new("Brushed-up crop")
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(mesh.name, mesh)
    bpy.context.collection.objects.link(obj)
    _finish(obj, "HairGary", True, mesh.name)
    mesh.materials.append(mat("CropGary"))
    for face in list(mesh.polygons)[(rows-2)*sides:]:
        face.material_index = 1


def _stroke(name, points, material, radius, closed=False):
    curve = bpy.data.curves.new(name, "CURVE")
    curve.dimensions = "3D"
    curve.bevel_depth = radius
    curve.bevel_resolution = 1
    curve.resolution_u = 3
    curve.use_fill_caps = True
    path = curve.splines.new("BEZIER")
    path.bezier_points.add(len(points) - 1)
    for knot, (x, y, z, width) in zip(path.bezier_points, points):
        knot.co = (x, y, z)
        knot.handle_left_type = knot.handle_right_type = "AUTO"
        knot.radius = width
    path.use_cyclic_u = closed
    obj = bpy.data.objects.new(name, curve)
    bpy.context.collection.objects.link(obj)
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.convert(target="MESH")
    _finish(obj, material, True, name)


def _glasses():
    metal = mat("SilverGary").node_tree.nodes.get("Principled BSDF")
    metal.inputs["Metallic"].default_value = .68
    metal.inputs["Roughness"].default_value = .32
    for side in (-1, 1):
        rim = []
        for i in range(16):
            a = 2*pi*i/16
            u = copysign(abs(cos(a))**.52, cos(a))
            v = copysign(abs(sin(a))**.58, sin(a))
            x = .151 + .129*u*(.96 + .04*v)
            z = .852 + .088*v + .009*u
            rim.append((side*x, -.385 + .91*x*x, z, 1 + .10*v))
        _stroke("Rounded silver rim", rim, "SilverGary", .0078, closed=True)
        arm = [(.277, -.315, .895, 1.2), (.295, -.277, .898, 1.1),
               (.346, -.163, .899, 1), (.368, -.047, .895, .9),
               (.36, .044, .862, .8)]
        _stroke("Temple", [(side*x, y, z, w) for x, y, z, w in arm], "SilverGary", .007)
    _stroke("Saddle bridge", [(-.026, -.385, .892, 1), (0, -.393, .902, 1),
                              (.026, -.385, .892, 1)], "SilverGary", .0075)


def _face_line(name, contour, material, radius):
    points = [(x, -sqrt(.36**2 - x*x - (z-.86)**2) - .002, z, w)
              for x, z, w in contour]
    _stroke(name, points, material, radius)


def build():
    villager_base(hair=False, sprout=False)
    _crop()
    for side in (-1, 1):
        sphere(.062, (side*.346, -.003, .847), "Skin", scale=(.61, .68, 1),
               seg=12, rings=8)
        brow = [(.049, .957, .45), (.09, .969, 1), (.15, .98, .86),
                (.186, .979, .64), (.219, .968, .16)]
        _face_line("Tapered brow", [(side*x, z, w) for x, z, w in brow], "BrowGary", .011)
    _glasses()
    sphere(.031, (0, -.351, .798), "Skin", scale=(1.13, .87, .82), seg=12, rings=8)
    _face_line("Closed smile", [(-.074, .703, .16), (-.039, .697, .7),
                               (0, .696, 1), (.043, .698, .7), (.077, .708, .16)],
               "SmileGary", .007)
