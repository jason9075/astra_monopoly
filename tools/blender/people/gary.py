"""Gary's swept-up spiky crop, fine silver spectacles and open blazer over a dark tee."""

from math import acos, atan2, ceil, cos, pi, radians, sin, sqrt

PAL["HairGary"] = _lin("#211e23")
PAL["CropGary"] = _lin("#403a3e")
PAL["BrowGary"] = _lin("#30292b")
PAL["SilverGary"] = _lin("#c2c5c7")
PAL["SmileGary"] = _lin("#493432")
PAL["JacketGary"] = _lin("#4a3f42")
PAL["LapelGary"] = _lin("#55494c")
PAL["TeeGary"] = _lin("#2e3240")
PAL["PantsGary"] = _lin("#2a2a30")


def _crop():
    # Azimuth zero faces the camera. The two contours describe the bottom
    # of the cut and the transition from clipped hair to longer top hair.
    # Both climb above the ears, leaving a short sideburn just in front.
    contours = [
        # degrees, bottom z, top of clipped band z
        (0,   1.088, 1.091),
        (25,  1.085, 1.089),
        (44,  1.070, 1.082),
        (57,  1.024, 1.064),
        (69,   .951, 1.040),
        (77,   .865, 1.020),
        (83,   .887, 1.007),
        (91,   .913,  .994),
        (104,  .902,  .977),
        (125,  .849,  .949),
        (150,  .804,  .922),
        (180,  .786,  .915),
    ]
    inner_radius = .378
    clip_radius = .385

    def contour(angle):
        degrees = abs((angle * 180 / pi + 180) % 360 - 180)
        for left, right in zip(contours, contours[1:]):
            if degrees <= right[0]:
                t = (degrees - left[0]) / (right[0] - left[0])
                return (left[1] + t * (right[1] - left[1]),
                        left[2] + t * (right[2] - left[2]))
        return contours[-1][1:]

    # A triangular height field gives each lock a long ramp and a short
    # return face. Its narrow end leans toward screen left and the back.
    # Sampling the field on the cap keeps every lock attached along its root.
    def lock_height(x, y):
        best = 0.
        for cx, cy, length, width, height in locks:
            dx, dy = x - cx, y - cy
            along = -.89 * dx + .456 * dy
            across = .456 * dx + .89 * dy
            t = along / length
            if 0. < t < 1.:
                peak = .80
                rise = min(t / peak, (1. - t) / (1. - peak))
                # The raised crest narrows as it approaches the point.
                profile = rise - abs(across) / (width * (1. - .42 * t))
                best = max(best, height * profile)
        return best

    # Root positions are in the skull's unit-disk projection. Staggering
    # successive rows puts visible valleys between the front and crown tips.
    locks = []
    for row, cy in enumerate((-.78, -.53, -.28, -.03, .22, .47, .68)):
        for col in range(6):
            cx = -.78 + .34 * col + (.13 if row % 2 else 0.)
            variation = sin(7.1 * col + 3.8 * row)
            root_y = cy + .035 * variation
            if cx * cx + root_y * root_y > .99:
                continue
            length = .39 + .065 * variation
            width = .18 + .018 * cos(3.2 * col + row)
            height = (.074 + .012 * variation) * (1. - .28 * max(0., cy))
            locks.append((cx, root_y, length, width, height))

    # Every triangle, including the underside and hem, lies in a narrow
    # angular patch. At the minimum radius .378, even a .15-radian patch
    # stays beyond .378*cos(.15) = .3737 from the centre at its flattest.
    sectors = 192
    top_rows = 76
    band_rows = 16
    angles = [2 * pi * i / sectors for i in range(sectors)]
    boundaries = []
    for a in angles:
        bottom, transition = contour(a)
        boundaries.append((acos((transition - .86) / clip_radius),
                           acos((bottom - .86) / clip_radius)))

    vertices = []
    faces = []
    materials = []

    def vertex(a, polar, radius):
        horizontal = radius * sin(polar)
        vertices.append((horizontal * sin(a), -horizontal * cos(a),
                         .86 + radius * cos(polar)))
        return len(vertices) - 1

    def face(indices, material, reverse=False):
        faces.append(indices[::-1] if reverse else indices)
        materials.append(material)

    def join(previous, ring, material, reverse=False):
        for i, current in enumerate(ring):
            j = (i + 1) % sectors
            if len(previous) == 1:
                face((previous[0], current, ring[j]), material, reverse)
            else:
                face((previous[i], current, ring[j]), material, reverse)
                face((previous[i], ring[j], previous[j]), material, reverse)

    def top_radius(a, polar, t):
        x = sin(polar) * sin(a)
        y = -sin(polar) * cos(a)
        # Leave volume behind the front hairline, then taper into the fade.
        blend = min(1., (1. - t) / .15)
        blend = blend * blend * (3. - 2. * blend)
        fullness = .025 + .021 * max(0., -y) + .009 * max(0., -x)
        return clip_radius + blend * (fullness + lock_height(x, y))

    previous = [vertex(0., 0., top_radius(0., 0., 0.))]
    for row in range(1, top_rows + 1):
        t = row / top_rows
        ring = []
        for a, (transition, _) in zip(angles, boundaries):
            polar = transition * t
            ring.append(vertex(a, polar, top_radius(a, polar, t)))
        join(previous, ring, 0)
        previous = ring

    for row in range(1, band_rows + 1):
        t = row / band_rows
        ring = [vertex(a, transition + t * (bottom - transition), clip_radius)
                for a, (transition, bottom) in zip(angles, boundaries)]
        join(previous, ring, 1)
        previous = ring
    outer_hem = previous

    # Close the entire cap with a concentric lining. Use the same hem rays
    # on both shells so the narrow closing strip never cuts into the skull.
    previous = [vertex(0., 0., inner_radius)]
    lining_rows = 40
    for row in range(1, lining_rows + 1):
        t = row / lining_rows
        ring = [vertex(a, bottom * t, inner_radius)
                for a, (_, bottom) in zip(angles, boundaries)]
        join(previous, ring, 1, reverse=True)
        previous = ring
    join(outer_hem, previous, 1)

    mesh = bpy.data.meshes.new("Gary swept crop")
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(mesh.name, mesh)
    bpy.context.collection.objects.link(obj)
    _finish(obj, "HairGary", True, mesh.name)
    mesh.materials.append(mat("CropGary"))
    mesh.polygons.foreach_set("material_index", materials)


def _stroke(name, points, material, radius, closed=False):
    curve = bpy.data.curves.new(name, "CURVE")
    curve.dimensions = "3D"
    curve.bevel_depth = radius
    curve.bevel_resolution = 2
    curve.resolution_u = 4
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
    metal.inputs["Metallic"].default_value = .72
    metal.inputs["Roughness"].default_value = .27

    def rim_y(x):
        return -.383 + .80 * x * x

    # Explicit corner arcs keep the top and bottom rails straight. Sample
    # the straights too so the wire follows the gentle wrap around the face.
    half_width, half_height, corner = .080, .045, .015
    outline = []
    for sx, sz, start in ((1, 1, 0), (-1, 1, 90),
                          (-1, -1, 180), (1, -1, 270)):
        cx = sx * (half_width - corner)
        cz = sz * (half_height - corner)
        for step in range(5):
            angle = radians(start + 90 * step / 4)
            outline.append((cx + corner * cos(angle), cz + corner * sin(angle)))

    for side in (-1, 1):
        rim = []
        for i, (u, v) in enumerate(outline):
            next_u, next_v = outline[(i + 1) % len(outline)]
            steps = max(1, ceil(max(abs(next_u - u), abs(next_v - v)) / .018))
            for step in range(steps):
                t = step / steps
                x = .120 + u + t * (next_u - u)
                z = .840 + v + t * (next_v - v)
                rim.append((side * x, rim_y(x), z, 1.))
        _stroke("Silver wire rim", rim, "SilverGary", .004, closed=True)

        arm = [(.200, rim_y(.200), .861, 1.),
               (.224, -.333, .862, 1.), (.286, -.242, .865, 1.),
               (.349, -.126, .871, 1.), (.373, -.039, .877, .95),
               (.373, .038, .851, .85)]
        _stroke("Silver temple", [(side*x, y, z, w) for x, y, z, w in arm],
                "SilverGary", .0038)

    _stroke("Silver saddle bridge",
            [(-.040, rim_y(.040), .855, 1.), (-.025, -.387, .862, 1.),
             (0., -.390, .866, 1.), (.025, -.387, .862, 1.),
             (.040, rim_y(.040), .855, 1.)], "SilverGary", .004)


def _face_line(name, contour, material, radius):
    points = [(x, -sqrt(.36**2 - x*x - (z-.86)**2) - .002, z, w)
              for x, z, w in contour]
    _stroke(name, points, material, radius)


def _outfit():
    # Gary is the boss, not on a team, so his clothes are fixed colours rather than the
    # team-tinted "Body" material: an open blazer showing a dark tee, over dark trousers.
    for obj in _built:
        if obj.data.materials[0].name != "Body":
            continue
        obj.data.materials[0] = mat("JacketGary")
        if obj.name.startswith(("ArmL", "ArmR")):
            continue  # blazer sleeves; the hands are separate Skin parts
        obj.data.materials.append(mat("TeeGary"))
        obj.data.materials.append(mat("PantsGary"))
        for face in obj.data.polygons:
            x, y, z = face.center  # local, unscaled sphere r .25
            if z < -.17:
                face.material_index = 2
            elif y < 0 and abs(x) < .055 + .035 * max(0, z - .1) / .15:
                face.material_index = 1  # the tee between the open fronts, widening to the neck
    for side in (-1, 1):
        # notched lapel laid on the torso front (same ellipsoid as the base body)
        lapel = prism([(side * .058, .535), (side * .118, .505), (side * .102, .462),
                       (side * .128, .448), (side * .066, .37)], .012, (0, 0, 0), "LapelGary")
        for vertex in lapel.data.vertices:
            x, y, z = vertex.co
            front = .225 * sqrt(max(0, 1 - (x / .25) ** 2 - ((z - .32) / .2625) ** 2))
            vertex.co.y = y - front - .004


def build():
    villager_base(hair=False, sprout=False)
    _outfit()
    _crop()
    for side in (-1, 1):
        sphere(.062, (side*.346, -.003, .847), "Skin", scale=(.61, .68, 1),
               seg=12, rings=8)
        brow = [(.071, .942, .40), (.099, .957, .90), (.138, .965, 1.),
                (.170, .961, .79), (.191, .947, .30)]
        _face_line("Arched brow", [(side*x, z, w) for x, z, w in brow],
                   "BrowGary", .009)
    _glasses()
    sphere(.020, (0, -.351, .805), "Skin", scale=(1., .75, .72),
           seg=12, rings=8)
    _face_line("Closed smile", [(-.058, .724, .45), (-.036, .715, .87),
                                (0., .712, 1.), (.036, .715, .87),
                                (.058, .725, .45)], "SmileGary", .0055)
