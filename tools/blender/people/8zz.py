"""8zz, the office stock game's anonymous retail trader."""

from math import cos, pi, sin, sqrt, tau

PAL["Canvas8zz"] = _lin("#c66548")
PAL["Bill8zz"] = _lin("#954935")
PAL["Fleece8zz"] = _lin("#397570")
PAL["Rib8zz"] = _lin("#2c615f")
PAL["Pocket8zz"] = _lin("#49837c")
PAL["Frame8zz"] = _lin("#222633")
PAL["Lens8zz"] = _lin("#293748")
PAL["Glint8zz"] = _lin("#829da8")
PAL["Gold8zz"] = _lin("#efbd61")
PAL["Smile8zz"] = _lin("#905954")


def _rings(name, rows, material):
    count = len(rows[0])
    faces = [tuple(reversed(range(count)))]
    for row in range(len(rows) - 1):
        for i in range(count):
            a = row * count + i
            b = row * count + (i + 1) % count
            faces.append((a, b, b + count, a + count))
    faces.append(tuple(range((len(rows) - 1) * count, len(rows) * count)))
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([point for row in rows for point in row], [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    return _finish(obj, material, True, name)


def _cord(name, points, radius, material):
    curve = bpy.data.curves.new(name, "CURVE")
    curve.dimensions = "3D"
    curve.bevel_depth = radius
    curve.bevel_resolution = 0
    curve.resolution_u = 2
    curve.use_fill_caps = True
    spline = curve.splines.new("BEZIER")
    spline.bezier_points.add(len(points) - 1)
    for knot, point in zip(spline.bezier_points, points):
        knot.co = point
        knot.handle_left_type = knot.handle_right_type = "AUTO"
    obj = bpy.data.objects.new(name, curve)
    bpy.context.collection.objects.link(obj)
    _finish(obj, material, False, name)


def _cap():
    # The bottom edge arches over the forehead, leaving the snap strap exposed.
    profile = [(.990, .345), (.996, .361), (1.020, .365), (1.070, .357),
               (1.143, .329), (1.208, .266), (1.257, .176), (1.280, .075),
               (1.284, .020)]

    def panel_point(angle, row, lift=0):
        z, radius = profile[row]
        arch = max(0, 1 - (angle / .49) ** 2)
        z += .076 * arch * max(0, 1 - row / 4)
        return ((radius + lift) * sin(angle), -(radius + lift) * cos(angle), z)

    _rings("Snapback crown", [[panel_point(tau * i / 36 - pi, row)
                               for i in range(36)] for row in range(len(profile))], "Canvas8zz")
    for angle in (-2*pi/3, -pi/3, pi/3, 2*pi/3, pi):
        _cord("Panel seam", [panel_point(angle, row, .001) for row in range(2, 9)],
              .0024, "Bill8zz")
    sphere(.026, (0, 0, 1.289), "Bill8zz", scale=(1, 1, .43), seg=12, rings=6)
    bill = sphere(1, (.022, .328, 1.000), "Bill8zz", scale=(.282, .259, .026),
                  seg=24, rings=8, name="Rear bill")
    bill.rotation_euler.x = .085
    _cord("Snap strap", [(.182*a, -.352 + .044*a*a, 1.001)
                         for a in (-1, -.5, 0, .5, 1)], .014, "Bill8zz")
    for x in (-.065, -.025, .015):
        sphere(.007, (x, -.365 + 1.55*x*x, 1.003), "Canvas8zz", seg=8, rings=4)


def _shades():
    # A broad acetate brow and tapered lower corners make a classic wayfarer.
    outline = [(-.116, .061), (-.108, .076), (.104, .078), (.125, .063),
               (.124, .030), (.104, -.043), (.082, -.063), (.053, -.069),
               (-.065, -.069), (-.091, -.055), (-.112, .007)]
    for side in (-1, 1):
        rotation = (0, 0, side * .32)
        for scale, y, depth, material in ((1, -.355, .027, "Frame8zz"),
                                          (.84, -.370, .012, "Lens8zz")):
            lens = prism([(side*x*scale, z*scale) for x, z in outline], depth,
                         (side*.143, y, .850), material, rot=rotation)
            edge = lens.modifiers.new("Rounded edge", "BEVEL")
            edge.width = .005
            edge.segments = 2
            lens.modifiers.new("Face normals", "WEIGHTED_NORMAL")
        _cord("Temple", [(side*.252, -.315, .895), (side*.303, -.235, .898),
                         (side*.354, -.105, .877), (side*.360, .025, .852)],
              .012, "Frame8zz")
        _cord("Lens reflection", [(side*.165-.016, -.376+side*(-.016)*.33, .881),
                                  (side*.165+.017, -.376+side*.017*.33, .897)],
              .0038, "Glint8zz")
    _cord("Bridge", [(-.046, -.388, .879), (0, -.390, .888),
                     (.046, -.388, .879)], .012, "Frame8zz")


def _hoodie():
    profile = [(.104, .169, .151), (.116, .199, .173), (.153, .211, .187),
               (.170, .246, .216), (.237, .262, .235), (.343, .268, .248),
               (.423, .253, .224), (.486, .219, .187), (.537, .167, .147),
               (.565, .120, .100)]
    rows = [[(rx*sin(i*tau/24), -ry*cos(i*tau/24), z)
             for i in range(24)] for z, rx, ry in profile]
    fleece = _rings("Slouchy pullover", rows, "Fleece8zz")
    fleece.data.materials.append(mat("Rib8zz"))
    for poly in list(fleece.data.polygons)[:49]:
        poly.material_index = 1
    hood = torus(.197, .062, (0, .027, .498), "Pocket8zz", rot=(.30, 0, 0),
                 seg=(24, 8))
    hood.scale = (1.12, .96, 1)

    # The pouch follows the belly. Its sloping edges are the hand openings.
    def pocket_y(x, z):
        return -(.225 + .23*(z-.182))*sqrt(1 - (x/.26)**2) - .004

    pouch_rows = []
    for z, width in ((.182, .135), (.192, .144), (.208, .143),
                     (.270, .099), (.280, .092)):
        xs = [width*i/4 for i in range(-4, 5)]
        front = [(x, pocket_y(x, z), z) for x in xs]
        back = [(x, y+.014, z) for x, y, z in reversed(front)]
        pouch_rows.append(front + back)
    _rings("Kangaroo pocket", pouch_rows, "Pocket8zz")
    for side in (-1, 1):
        _cord("Pocket welt", [(side*x, pocket_y(x, z)-.002, z)
                              for x, z in ((.142, .204), (.121, .237), (.099, .270))],
              .0045, "Rib8zz")

    # A small run of interlocking links settles onto the front of the fleece.
    for i in range(-6, 7):
        a = i*.156
        x, y, z = .178*sin(a), -.253 + .115*(1-cos(a)), .348 + .226*(1-cos(a))
        link = torus(.016, .0048, (x, y, z), "Gold8zz",
                     rot=(pi/2 - .55*(i % 2), -.99*a, .45*a), seg=(10, 4))
        link.scale = (1.14, .76, 1)


def build():
    villager_base(hair=False, sprout=False)
    for obj in _built:
        if obj.name.split(".")[0] in ("ArmL", "ArmR"):
            obj.data.materials[0] = mat("Fleece8zz")
            obj.data.materials.append(mat("Rib8zz"))
            obj.data.materials.append(mat("Skin"))
            for poly in obj.data.polygons:
                if poly.center.z < -.047:
                    poly.material_index = 2
                elif poly.center.z < -.026:
                    poly.material_index = 1
    _hoodie()
    _cap()
    _shades()
    sphere(.033, (0, -.351, .784), "Skin", scale=(1, .81, .78), seg=12, rings=6)
    smile = [(-.068, .724), (-.035, .708), (0, .704), (.039, .710), (.071, .728)]
    _cord("Smile", [(x, -sqrt(.36**2-x*x-(z-.86)**2)-.002, z) for x, z in smile],
          .0065, "Smile8zz")
