"""Joe's spiky black crop, thin silver rectangular glasses and an open-collar shirt."""

from math import acos, cos, pi, sin, sqrt

PAL["HairJoe"] = _lin("#28262b")
PAL["BrowJoe"] = _lin("#282528")
PAL["WireJoe"] = _lin("#d3d6db")
PAL["LipJoe"] = _lin("#292325")


def crop():
    # Build both sides of the hair on concentric shells. The inner surface
    # follows the fringe all the way to each tip so the hem can close locally.
    widths = (1.1, .8, 1.2, .9, 1.1, .85, 1.15, 1., .85, 1.2, .95, 1.,
              .85, 1.1, .95, 1.15, .8, 1.1, 1., .85, 1.2, .9, 1.05, .95,
              1.15, .8, 1.05, .95)
    lengths = (1., .85, 1.12, .91, 1.05, .86, .98)
    sections = []
    start = -.08
    angle_unit = 2 * pi / sum(widths)
    for i, width in enumerate(widths):
        span = width * angle_unit
        # One off-centre point per lock. The longer edge gives it a swept
        # silhouette, while the short return edge cuts a sharp notch.
        tip_at = .31 if i % 4 != 2 else .46
        for j in range(8):
            u = (tip_at * j / 4 if j < 4
                 else tip_at + (1 - tip_at) * (j - 4) / 4)
            tooth = u / tip_at if j < 4 else (1 - u) / (1 - tip_at)
            angle = start + span * u
            front = max(0., cos(angle))
            back = max(0., -cos(angle))
            root_z = .920 + .128 * front ** .85 - .098 * back
            length = (.045 + .029 * front) * lengths[i % len(lengths)]
            tip_z = root_z - length * tooth
            sections.append((angle, tooth, tip_z))
        start += span

    vertices = []
    faces = []
    rows = 36
    count = len(sections)

    def shell(inner):
        pole = len(vertices)
        vertices.append((0., 0., .86 + (.386 if inner else .422)))
        previous = None
        for row in range(1, rows + 1):
            t = row / rows
            ring = []
            for angle, tooth, tip_z in sections:
                # Carry each pointed ridge over the dome. Two overlapping
                # bands of raised tips break up the crown and rear outline.
                upper = max(0., 1 - abs(t - .36) / .14)
                lower = max(0., 1 - abs(t - .70) / .19)
                radius = (.410 + .012 * (1 - t)
                          + tooth * (.012 * t + .025 * upper + .021 * lower))
                hem = acos((tip_z - .86) / (.410 + .012 * tooth))
                polar = t * hem
                azimuth = angle + .42 * (1 - t) - .10 * t * t
                if inner:
                    radius = .386
                ring.append(len(vertices))
                vertices.append((radius * sin(polar) * sin(azimuth),
                                 -radius * sin(polar) * cos(azimuth),
                                 .86 + radius * cos(polar)))
            for i, a in enumerate(ring):
                j = (i + 1) % count
                if previous is None:
                    patch = [(pole, a, ring[j])]
                else:
                    # Explicit triangles keep the twisted lock surfaces
                    # consistent in the viewport and in mesh exports.
                    patch = [(previous[i], a, ring[j]),
                             (previous[i], ring[j], previous[j])]
                for triangle in patch:
                    faces.append(triangle[::-1] if inner else triangle)
            previous = ring
        return previous

    outer = shell(False)
    inner = shell(True)
    for i in range(count):
        j = (i + 1) % count
        faces.append((outer[i], inner[i], inner[j], outer[j]))

    mesh = bpy.data.meshes.new("Combed crop")
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    obj = bpy.data.objects.new("Combed crop", mesh)
    bpy.context.collection.objects.link(obj)
    _finish(obj, "HairJoe", True, None)


def stroke(name, points, radius, material, closed=False, taper=None, linear=False):
    curve = bpy.data.curves.new(name, "CURVE")
    curve.dimensions = "3D"
    curve.bevel_depth = radius
    curve.bevel_resolution = 2
    curve.use_fill_caps = True
    if linear:
        spline = curve.splines.new("POLY")
        spline.points.add(len(points) - 1)
        for point, position in zip(spline.points, points):
            point.co = (*position, 1.)
    else:
        spline = curve.splines.new("BEZIER")
        spline.bezier_points.add(len(points) - 1)
        for i, (point, position) in enumerate(zip(spline.bezier_points, points)):
            point.co = position
            point.handle_left_type = point.handle_right_type = "AUTO"
            if taper is not None:
                point.radius = taper[i]
        spline.resolution_u = 6
    spline.use_cyclic_u = closed
    obj = bpy.data.objects.new(name, curve)
    bpy.context.collection.objects.link(obj)
    curve.materials.append(mat(material))
    _built.append(obj)


def face_y(x, z):
    return -sqrt(.36 ** 2 - x ** 2 - (z - .86) ** 2)


def spectacles():
    wire = mat("WireJoe")
    wire.metallic = .82
    wire.roughness = .27
    if wire.use_nodes:
        for node in wire.node_tree.nodes:
            if node.type == "BSDF_PRINCIPLED":
                node.inputs["Metallic"].default_value = .82
                node.inputs["Roughness"].default_value = .27

    # Sample the straight runs as well as the corner arcs. In front view
    # the runs stay straight, while in depth they track the convex face.
    left, right = .035, .205
    bottom, top = .790, .890
    corner = .014
    corners = ((right - corner, top - corner, 0),
               (left + corner, top - corner, 1),
               (left + corner, bottom + corner, 2),
               (right - corner, bottom + corner, 3))
    outline = []
    for cx, cz, quadrant in corners:
        for j in range(7):
            angle = (quadrant + j / 6) * pi / 2
            outline.append((cx + corner * cos(angle), cz + corner * sin(angle)))

    for side in (-1, 1):
        rim = []
        for i, (x, z) in enumerate(outline):
            nx, nz = outline[(i + 1) % len(outline)]
            steps = max(1, math.ceil(math.hypot(nx - x, nz - z) / .009))
            for j in range(steps):
                u = j / steps
                px, pz = x + u * (nx - x), z + u * (nz - z)
                rim.append((side * px, face_y(px, pz) - .018, pz))
        stroke("Lens rim", rim, .0037, "WireJoe", closed=True, linear=True)

        hinge_z = .853
        arm = ((right, face_y(right, hinge_z) - .018, hinge_z),
               (.252, -.282, .855), (.315, -.211, .858),
               (.355, -.130, .860), (.372, -.061, .859),
               (.373, -.019, .851), (.371, .008, .836))
        stroke("Temple", [(side * x, y, z) for x, y, z in arm], .0039, "WireJoe")

    z = .852
    y = face_y(left, z) - .018
    stroke("Raised bridge", [(-left, y, z), (left, y, z)],
           .0038, "WireJoe", linear=True)


def collar():
    # The shirt itself stays the base "Body" material so the screen can tint it in the team
    # colour (that is how players tell pawns apart); only the open lapels are added on top.
    def panel(points, material, offset):
        # The winding stays consistent when the opposite lapel is mirrored.
        area = sum(x * points[(i + 1) % len(points)][1]
                   - z * points[(i + 1) % len(points)][0]
                   for i, (x, z) in enumerate(points))
        obj = prism(points if area > 0 else points[::-1],
                    .008, (0, 0, 0), material)
        for vertex in obj.data.vertices:
            x, y, z = vertex.co
            front = .225 * sqrt(max(0., 1 - (x / .25) ** 2
                                     - ((z - .32) / .2625) ** 2))
            vertex.co.y = y - front - offset
        obj.data.update()

    # The insert extends under both lapels so its sloping edges meet the cloth.
    panel([(-.060, .535), (0., .454), (.060, .535), (0., .548)],
          "Skin", .010)
    for side in (-1, 1):
        flap = [(side * .055, .538), (side * .116, .510),
                (side * .130, .480), (side * .082, .482),
                (side * .089, .469), (0., .449)]
        panel(flap, "Body", .019)


def build():
    villager_base(hair=False, sprout=False)
    for obj in _built:
        if obj.data.materials[0].name == "Eye":
            # Joe's eyes read as a narrow, smiling squint rather than the base's tall ovals
            obj.scale.z *= .42
            obj.scale.x *= 1.15
    collar()
    crop()
    for side in (-1, 1):
        sphere(.055, (side * .35, -.018, .837), "Skin", scale=(.56, .72, .97),
               seg=12, rings=8)
        brow = ((.074, .944), (.098, .952), (.128, .954),
                (.155, .951), (.177, .941))
        stroke("Tapered brow", [(side * x, face_y(x, z) - .006, z) for x, z in brow],
               .009, "BrowJoe", taper=(.32, .88, 1., .77, .22))

    sphere(.037, (0, -.355, .802), "Skin", scale=(1.08, .83, .85),
           seg=12, rings=8)
    smile = ((-.047, .709), (-.029, .697), (0., .693),
             (.029, .697), (.047, .709))
    stroke("Closed smile", [(x, face_y(x, z) - .005, z) for x, z in smile],
           .0054, "LipJoe", taper=(.57, .93, 1., .93, .57))
    spectacles()
