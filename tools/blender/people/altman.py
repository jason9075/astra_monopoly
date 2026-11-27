"""Sam Altman with a tousled forelock and a soft sage pullover."""
from math import cos, exp, pi, sin, sqrt, tau

PAL["HairAltman"] = _lin("#a07d60")
PAL["BrowAltman"] = _lin("#85644f")
PAL["EyesAltman"] = _lin("#435864")
PAL["SmileAltman"] = _lin("#a3675d")
PAL["BlushAltman"] = _lin("#edc5b2")
PAL["SageAltman"] = _lin("#94ac93")
PAL["RibAltman"] = _lin("#839d84")
PAL["DenimAltman"] = _lin("#445064")


def _tousled_crop():
    # Broad locks share a scalp. Their ridges bend out of the off-centre
    # crown and end at different heights over the forehead and temples.
    sides, rows = 96, 16
    points = [(-.057, .058, 1.255)]
    faces = []
    for row in range(1, rows + 2):
        t = min(row / rows, 1)
        for i in range(sides):
            a = tau * i / sides
            front = max(0, cos(a))
            phase = 11*a + .8*sin(3*a) + .45*sin(5*a) + .6*sin(pi*t + 2*a)
            ridge = (.5 + .5*cos(phase))**1.25
            edge = 1.56 - .62*cos(a) - .14*exp(-((cos(a)-.57)/.18)**2)
            edge += .08*sin(3*a)*front + (.03 + .09*front)*ridge
            polar = edge*t
            sweep = a + .86*(1-t) + .31*sin(pi*t)*sin(2*a+.4)
            dx = sin(polar)*sin(sweep) - .15*(1-t)**2
            dy = -sin(polar)*cos(sweep) + .15*(1-t)**2
            dz = cos(polar)
            length = sqrt(dx*dx + dy*dy + dz*dz)
            lift = sin(pi*t)**1.7
            radius = .368 + lift*(.009 + (.012 + .022*front)*ridge)
            if row > rows:
                radius = .349
            # Lift and sweep the front of each lock into the quiff. The
            # displacement fades into the crown and both clipped sides.
            quiff = front**3 * exp(-((t-.60)/.23)**2) * (.28 + .72*ridge)
            points.append((radius*dx/length - .071*quiff,
                           radius*dy/length - .019*quiff,
                           .86 + radius*dz/length + .035*(1-t)**2 + .076*quiff))
            j = 1 + (row-1)*sides + i
            k = 1 + (row-1)*sides + (i+1) % sides
            faces.append((0, j, k) if row == 1 else (j-sides, j, k, k-sides))
    mesh = bpy.data.meshes.new("Tousled crop")
    mesh.from_pydata(points, [], faces)
    mesh.update()
    crop = bpy.data.objects.new(mesh.name, mesh)
    bpy.context.collection.objects.link(crop)
    _finish(crop, "HairAltman", True, mesh.name)


def _face_stroke(name, profile, width, material):
    curve = bpy.data.curves.new(name, "CURVE")
    curve.dimensions = "3D"
    curve.resolution_u = 3
    curve.bevel_depth = width
    curve.bevel_resolution = 1
    path = curve.splines.new("BEZIER")
    path.bezier_points.add(len(profile)-1)
    for knot, (x, z, weight) in zip(path.bezier_points, profile):
        knot.co = (x, -sqrt(.36**2 - x*x - (z-.86)**2) - .002, z)
        knot.radius = weight
        knot.handle_left_type = knot.handle_right_type = "AUTO"
    obj = bpy.data.objects.new(name, curve)
    bpy.context.collection.objects.link(obj)
    _finish(obj, material, False, name)


def build():
    villager_base(hair=False, sprout=False)
    for obj in _built:
        material = obj.data.materials[0].name
        if material == "Body":
            obj.data.materials[0] = mat("SageAltman")
            obj.data.materials.append(mat("Skin"))
            if obj.name.startswith("Arm"):
                for face in obj.data.polygons:
                    if face.center.z < -.060:
                        face.material_index = 1
            else:
                obj.data.materials.append(mat("DenimAltman"))
                for face in obj.data.polygons:
                    if face.center.z > .15:
                        face.material_index = 1
                    elif face.center.z < -.14:
                        face.material_index = 2
        elif material == "Eye":
            obj.data.materials[0] = mat("EyesAltman")
        elif material == "Cheek":
            obj.data.materials[0] = mat("BlushAltman")
            obj.scale.y *= .42
            obj.scale.z *= .64
            obj.location.y = -.284
            obj.rotation_euler.z = .59 if obj.location.x > 0 else -.59
            obj.rotation_euler.x = .32

    # The band follows the upper latitude of the torso, including its Y scale.
    collar = torus(.202, .011, (0, 0, .474), "RibAltman", seg=(32, 8))
    collar.scale.y = .90
    _tousled_crop()
    for side in (-1, 1):
        sphere(.051, (side*.351, -.025, .844), "Skin", scale=(.67, .70, 1.12),
               seg=12, rings=8)
        sphere(.010, (side*.12-.009, -.366, .854), "Dot", seg=8, rings=5)
        brow = [(.059, .927, .45), (.100, .942, 1), (.151, .946, .82), (.196, .933, .16)]
        _face_stroke("Brow", [(side*x, z, w) for x, z, w in brow], .012, "BrowAltman")
    sphere(.035, (0, -.352, .805), "Skin", scale=(.88, 1.06, 1.20), seg=12, rings=8)
    _face_stroke("Smile", [(-.089, .731, .18), (-.055, .716, .8), (.004, .712, 1),
                           (.054, .719, .85), (.088, .738, .18)], .008, "SmileAltman")
